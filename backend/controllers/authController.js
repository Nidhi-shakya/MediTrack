const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const storage = require('../services/storageService');
const { recordAudit, getRecentAuditLogs, getClientIp } = require('../services/auditService');
const { isStrongPassword } = require('../middleware/validator');
const {
  CSRF_COOKIE_NAME,
  parseCookies,
  isSecureCookieEnv,
  generateCsrfToken,
  setCsrfCookie,
} = require('../middleware/csrf');
const {
  signAccessToken,
  signPatientToken,
  signRefreshToken,
  verifyRefreshToken,
  JWT_ACCESS_EXPIRES_IN,
} = require('../middleware/auth');

const REFRESH_COOKIE_NAME = 'meditrack_refresh_token';
const PATIENT_REFRESH_COOKIE_NAME = 'meditrack_patient_refresh_token';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;

const hashToken = (token) => {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
};

const setAuthCookie = (res, name, token, path, req) => {
  const isSecure = isSecureCookieEnv(req);
  res.cookie(name, token, {
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? 'none' : 'lax',
    path,
    maxAge: SEVEN_DAYS_MS,
  });
};

const clearAuthCookie = (res, name, path, req) => {
  const isSecure = isSecureCookieEnv(req);
  res.clearCookie(name, {
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? 'none' : 'lax',
    path,
  });
};

const buildUserPayload = (staff) => ({
  id: String(staff._id),
  username: staff.username,
  role: staff.role,
  name: staff.name,
});

const buildPatientPayload = (user) => ({
  id: String(user._id),
  identifier: user.identifier,
  name: user.name,
  role: 'patient',
});

const getCsrfToken = (req, res) => {
  const cookies = parseCookies(req);
  const csrfToken = cookies[CSRF_COOKIE_NAME] || generateCsrfToken();
  setCsrfCookie(res, csrfToken, req);
  return res.status(200).json({
    success: true,
    csrfToken,
  });
};

const login = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { pin, password, role, username } = req.body;
    const credential = password || pin;

    if (!credential || typeof credential !== 'string' || !credential.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Staff password is required.',
        code: 'MISSING_CREDENTIALS',
      });
    }

    const identifier = username || role || 'reception';
    let staff = await storage.findStaffByUsername(identifier);
    if (!staff) {
      staff = await storage.findStaffByRole(identifier);
    }

    if (!staff) {
      await recordAudit({
        event: 'STAFF_LOGIN_FAILED',
        actorId: String(identifier).slice(0, 40),
        actorRole: 'unknown',
        targetType: 'staff',
        ip,
        outcome: 'FAILURE',
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid staff credentials.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    if (staff.lockUntil && new Date(staff.lockUntil).getTime() > Date.now()) {
      await recordAudit({
        event: 'STAFF_LOGIN_LOCKED',
        actorId: String(staff._id),
        actorRole: staff.role,
        targetType: 'staff',
        targetId: String(staff._id),
        ip,
        outcome: 'DENIED',
      });
      return res.status(423).json({
        success: false,
        message: 'Account temporarily locked due to repeated failed attempts. Try again in 15 minutes.',
        code: 'ACCOUNT_LOCKED',
      });
    }

    const isMatch = await bcrypt.compare(String(credential).trim(), staff.passwordHash);
    if (!isMatch) {
      const lockState = await storage.recordStaffFailedLogin(staff._id);
      await recordAudit({
        event: lockState.locked ? 'STAFF_ACCOUNT_LOCKED' : 'STAFF_LOGIN_FAILED',
        actorId: String(staff._id),
        actorRole: staff.role,
        targetType: 'staff',
        targetId: String(staff._id),
        ip,
        outcome: 'FAILURE',
      });
      return res.status(lockState.locked ? 423 : 401).json({
        success: false,
        message: lockState.locked
          ? 'Too many failed attempts. Account locked for 15 minutes.'
          : 'Authentication failed: Invalid staff credentials.',
        code: lockState.locked ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
      });
    }

    await storage.resetStaffFailedLogins(staff._id);

    const payload = buildUserPayload(staff);
    const token = signAccessToken(payload);
    const refreshToken = signRefreshToken({ ...payload, subjectType: 'staff' });
    const expiresAt = new Date(Date.now() + SEVEN_DAYS_MS);
    const csrfToken = generateCsrfToken();

    await storage.saveRefreshToken(staff._id, hashToken(refreshToken), expiresAt);
    setAuthCookie(res, REFRESH_COOKIE_NAME, refreshToken, '/api/auth', req);
    setCsrfCookie(res, csrfToken, req);

    await recordAudit({
      event: 'STAFF_LOGIN_SUCCESS',
      actorId: payload.id,
      actorRole: payload.role,
      targetType: 'staff',
      targetId: payload.id,
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(200).json({
      success: true,
      message: `Staff authenticated successfully as ${staff.role.toUpperCase()}.`,
      token,
      csrfToken,
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      user: payload,
    });
  } catch (error) {
    next(error);
  }
};

const refresh = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const cookies = parseCookies(req);
    const incomingToken = cookies[REFRESH_COOKIE_NAME];

    if (!incomingToken) {
      return res.status(401).json({
        success: false,
        message: 'Refresh session missing. Please sign in again.',
        code: 'REFRESH_TOKEN_MISSING',
      });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(incomingToken, 'staff');
    } catch (err) {
      clearAuthCookie(res, REFRESH_COOKIE_NAME, '/api/auth', req);
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired refresh session. Please sign in again.',
        code: 'INVALID_REFRESH_TOKEN',
      });
    }

    const oldHash = hashToken(incomingToken);
    const isValidStored = await storage.hasRefreshToken(decoded.id, oldHash);

    if (!isValidStored) {
      await storage.revokeRefreshToken(decoded.id);
      clearAuthCookie(res, REFRESH_COOKIE_NAME, '/api/auth', req);
      await recordAudit({
        event: 'REFRESH_TOKEN_REUSE_DETECTED',
        actorId: String(decoded.id),
        actorRole: decoded.role || 'unknown',
        targetType: 'staff',
        targetId: String(decoded.id),
        ip,
        outcome: 'DENIED',
      });
      return res.status(401).json({
        success: false,
        message: 'Refresh token has been revoked or rotated. Please sign in again.',
        code: 'REVOKED_REFRESH_TOKEN',
      });
    }

    const staff = await storage.findStaffById(decoded.id);
    if (!staff) {
      clearAuthCookie(res, REFRESH_COOKIE_NAME, '/api/auth', req);
      return res.status(401).json({
        success: false,
        message: 'Staff account no longer active.',
        code: 'STAFF_NOT_FOUND',
      });
    }

    const payload = buildUserPayload(staff);
    const newAccessToken = signAccessToken(payload);
    const newRefreshToken = signRefreshToken({ ...payload, subjectType: 'staff' });
    const newExpiresAt = new Date(Date.now() + SEVEN_DAYS_MS);
    const newCsrfToken = generateCsrfToken();

    await storage.rotateRefreshToken(staff._id, oldHash, hashToken(newRefreshToken), newExpiresAt);
    setAuthCookie(res, REFRESH_COOKIE_NAME, newRefreshToken, '/api/auth', req);
    setCsrfCookie(res, newCsrfToken, req);

    await recordAudit({
      event: 'STAFF_TOKEN_REFRESHED',
      actorId: payload.id,
      actorRole: payload.role,
      targetType: 'staff',
      targetId: payload.id,
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(200).json({
      success: true,
      message: 'Session refreshed successfully.',
      token: newAccessToken,
      csrfToken: newCsrfToken,
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      user: payload,
    });
  } catch (error) {
    next(error);
  }
};

const logout = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const cookies = parseCookies(req);
    const incomingToken = cookies[REFRESH_COOKIE_NAME];

    if (incomingToken) {
      try {
        const decoded = verifyRefreshToken(incomingToken, 'staff');
        await storage.revokeRefreshToken(decoded.id, hashToken(incomingToken));
        await recordAudit({
          event: 'STAFF_LOGOUT',
          actorId: String(decoded.id),
          actorRole: decoded.role || 'staff',
          targetType: 'staff',
          targetId: String(decoded.id),
          ip,
          outcome: 'SUCCESS',
        });
      } catch (e) {
      }
    }

    clearAuthCookie(res, REFRESH_COOKIE_NAME, '/api/auth', req);
    return res.status(200).json({
      success: true,
      message: 'Signed out successfully.',
    });
  } catch (error) {
    next(error);
  }
};

const changePassword = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Current password is required.',
        code: 'MISSING_CURRENT_PASSWORD',
      });
    }

    if (typeof newPassword !== 'string' || newPassword.trim().length < 4 || newPassword.trim().length > 72) {
      return res.status(400).json({
        success: false,
        message: 'New PIN or password must be between 4 and 72 characters.',
        code: 'WEAK_PASSWORD',
      });
    }

    const staff = await storage.findStaffById(req.user.id);
    if (!staff) {
      return res.status(404).json({
        success: false,
        message: 'Staff account not found.',
        code: 'STAFF_NOT_FOUND',
      });
    }

    const isMatch = await bcrypt.compare(String(currentPassword).trim(), staff.passwordHash);
    if (!isMatch) {
      await recordAudit({
        event: 'STAFF_PASSWORD_CHANGE_FAILED',
        actorId: req.user.id,
        actorRole: req.user.role,
        targetType: 'staff',
        targetId: req.user.id,
        ip,
        outcome: 'FAILURE',
      });
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect.',
        code: 'INVALID_CURRENT_PASSWORD',
      });
    }

    await storage.updateStaffPassword(staff._id, newPassword);
    clearAuthCookie(res, REFRESH_COOKIE_NAME, '/api/auth', req);

    await recordAudit({
      event: 'STAFF_PASSWORD_CHANGED',
      actorId: req.user.id,
      actorRole: req.user.role,
      targetType: 'staff',
      targetId: req.user.id,
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(200).json({
      success: true,
      message: 'Password updated securely. Please sign in again.',
    });
  } catch (error) {
    next(error);
  }
};

const patientRegister = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { name, identifier, password } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Full name must be between 2 and 100 characters.',
        code: 'INVALID_NAME',
      });
    }

    const cleanId = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
    if (!EMAIL_REGEX.test(cleanId) && !PHONE_REGEX.test(cleanId)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address or 10-digit Indian mobile number.',
        code: 'INVALID_IDENTIFIER',
      });
    }

    if (!isStrongPassword(password)) {
      return res.status(400).json({
        success: false,
        message:
          'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.',
        code: 'WEAK_PASSWORD',
      });
    }

    const created = await storage.createPatientUser({
      name: name.trim(),
      identifier: cleanId,
      password,
    });

    const payload = buildPatientPayload(created);
    const token = signPatientToken(payload);
    const refreshToken = signRefreshToken({ ...payload, subjectType: 'patient' });
    const expiresAt = new Date(Date.now() + SEVEN_DAYS_MS);
    const csrfToken = generateCsrfToken();

    await storage.savePatientRefreshToken(created._id, hashToken(refreshToken), expiresAt);
    setAuthCookie(res, PATIENT_REFRESH_COOKIE_NAME, refreshToken, '/api/auth/patient', req);
    setCsrfCookie(res, csrfToken, req);

    await recordAudit({
      event: 'PATIENT_USER_REGISTERED',
      actorId: payload.id,
      actorRole: 'patient',
      targetType: 'patientUser',
      targetId: payload.id,
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(201).json({
      success: true,
      message: 'Reminder account created securely.',
      token,
      csrfToken,
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      patientUser: payload,
    });
  } catch (error) {
    next(error);
  }
};

const patientLogin = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const { identifier, password } = req.body;
    const cleanId = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';

    if (!cleanId || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Email/mobile and password are required.',
        code: 'MISSING_CREDENTIALS',
      });
    }

    const user = await storage.findPatientUserByIdentifier(cleanId);
    if (!user) {
      await recordAudit({
        event: 'PATIENT_LOGIN_FAILED',
        actorId: 'unknown',
        actorRole: 'patient',
        targetType: 'patientUser',
        ip,
        outcome: 'FAILURE',
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid account credentials.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) {
      return res.status(423).json({
        success: false,
        message: 'Account temporarily locked due to repeated failed attempts. Try again in 15 minutes.',
        code: 'ACCOUNT_LOCKED',
      });
    }

    const isMatch = await bcrypt.compare(String(password).trim(), user.passwordHash);
    if (!isMatch) {
      const lockState = await storage.recordPatientFailedLogin(user._id);
      await recordAudit({
        event: lockState.locked ? 'PATIENT_ACCOUNT_LOCKED' : 'PATIENT_LOGIN_FAILED',
        actorId: String(user._id),
        actorRole: 'patient',
        targetType: 'patientUser',
        targetId: String(user._id),
        ip,
        outcome: 'FAILURE',
      });
      return res.status(lockState.locked ? 423 : 401).json({
        success: false,
        message: lockState.locked
          ? 'Too many failed attempts. Account locked for 15 minutes.'
          : 'Invalid account credentials.',
        code: lockState.locked ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
      });
    }

    await storage.resetPatientFailedLogins(user._id);

    const payload = buildPatientPayload(user);
    const token = signPatientToken(payload);
    const refreshToken = signRefreshToken({ ...payload, subjectType: 'patient' });
    const expiresAt = new Date(Date.now() + SEVEN_DAYS_MS);
    const csrfToken = generateCsrfToken();

    await storage.savePatientRefreshToken(user._id, hashToken(refreshToken), expiresAt);
    setAuthCookie(res, PATIENT_REFRESH_COOKIE_NAME, refreshToken, '/api/auth/patient', req);
    setCsrfCookie(res, csrfToken, req);

    await recordAudit({
      event: 'PATIENT_LOGIN_SUCCESS',
      actorId: payload.id,
      actorRole: 'patient',
      targetType: 'patientUser',
      targetId: payload.id,
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(200).json({
      success: true,
      message: 'Signed in to medication reminders.',
      token,
      csrfToken,
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      patientUser: payload,
    });
  } catch (error) {
    next(error);
  }
};

const patientRefresh = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const cookies = parseCookies(req);
    const incomingToken = cookies[PATIENT_REFRESH_COOKIE_NAME];

    if (!incomingToken) {
      return res.status(401).json({
        success: false,
        message: 'Patient refresh session missing.',
        code: 'REFRESH_TOKEN_MISSING',
      });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(incomingToken, 'patient');
    } catch (err) {
      clearAuthCookie(res, PATIENT_REFRESH_COOKIE_NAME, '/api/auth/patient', req);
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired patient refresh session.',
        code: 'INVALID_REFRESH_TOKEN',
      });
    }

    const oldHash = hashToken(incomingToken);
    const isValidStored = await storage.hasPatientRefreshToken(decoded.id, oldHash);
    if (!isValidStored) {
      await storage.revokePatientRefreshToken(decoded.id);
      clearAuthCookie(res, PATIENT_REFRESH_COOKIE_NAME, '/api/auth/patient', req);
      return res.status(401).json({
        success: false,
        message: 'Patient refresh token revoked or rotated.',
        code: 'REVOKED_REFRESH_TOKEN',
      });
    }

    const user = await storage.findPatientUserById(decoded.id);
    if (!user) {
      clearAuthCookie(res, PATIENT_REFRESH_COOKIE_NAME, '/api/auth/patient', req);
      return res.status(401).json({
        success: false,
        message: 'Patient account not found.',
        code: 'ACCOUNT_NOT_FOUND',
      });
    }

    const payload = buildPatientPayload(user);
    const newAccessToken = signPatientToken(payload);
    const newRefreshToken = signRefreshToken({ ...payload, subjectType: 'patient' });
    const newExpiresAt = new Date(Date.now() + SEVEN_DAYS_MS);
    const newCsrfToken = generateCsrfToken();

    await storage.rotatePatientRefreshToken(user._id, oldHash, hashToken(newRefreshToken), newExpiresAt);
    setAuthCookie(res, PATIENT_REFRESH_COOKIE_NAME, newRefreshToken, '/api/auth/patient', req);
    setCsrfCookie(res, newCsrfToken, req);

    await recordAudit({
      event: 'PATIENT_TOKEN_REFRESHED',
      actorId: payload.id,
      actorRole: 'patient',
      targetType: 'patientUser',
      targetId: payload.id,
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(200).json({
      success: true,
      token: newAccessToken,
      csrfToken: newCsrfToken,
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      patientUser: payload,
    });
  } catch (error) {
    next(error);
  }
};

const patientLogout = async (req, res, next) => {
  const ip = getClientIp(req);
  try {
    const cookies = parseCookies(req);
    const incomingToken = cookies[PATIENT_REFRESH_COOKIE_NAME];

    if (incomingToken) {
      try {
        const decoded = verifyRefreshToken(incomingToken, 'patient');
        await storage.revokePatientRefreshToken(decoded.id, hashToken(incomingToken));
        await recordAudit({
          event: 'PATIENT_LOGOUT',
          actorId: String(decoded.id),
          actorRole: 'patient',
          targetType: 'patientUser',
          targetId: String(decoded.id),
          ip,
          outcome: 'SUCCESS',
        });
      } catch (e) {
      }
    }

    clearAuthCookie(res, PATIENT_REFRESH_COOKIE_NAME, '/api/auth/patient', req);
    return res.status(200).json({
      success: true,
      message: 'Signed out of medication reminders.',
    });
  } catch (error) {
    next(error);
  }
};

const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    user: req.user,
  });
};

const getAuditLogs = async (req, res, next) => {
  try {
    const logs = await getRecentAuditLogs(req.query.limit);
    return res.status(200).json({
      success: true,
      count: logs.length,
      data: logs,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCsrfToken,
  login,
  refresh,
  logout,
  changePassword,
  patientRegister,
  patientLogin,
  patientRefresh,
  patientLogout,
  getMe,
  getAuditLogs,
};
