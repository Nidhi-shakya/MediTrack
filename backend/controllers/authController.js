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

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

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

const buildStaffPayload = (staff) => ({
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

const SESSION_CONFIG = {
  staff: {
    subjectType: 'staff',
    cookieName: REFRESH_COOKIE_NAME,
    cookiePath: '/api/auth',
    userKey: 'user',
    targetType: 'staff',
    buildPayload: buildStaffPayload,
    signAccess: signAccessToken,
    saveToken: storage.saveRefreshToken,
    hasToken: storage.hasRefreshToken,
    rotateToken: storage.rotateRefreshToken,
    revokeToken: storage.revokeRefreshToken,
    findById: storage.findStaffById,
    refreshEvent: 'STAFF_TOKEN_REFRESHED',
    logoutEvent: 'STAFF_LOGOUT',
  },
  patient: {
    subjectType: 'patient',
    cookieName: PATIENT_REFRESH_COOKIE_NAME,
    cookiePath: '/api/auth/patient',
    userKey: 'patientUser',
    targetType: 'patientUser',
    buildPayload: buildPatientPayload,
    signAccess: signPatientToken,
    saveToken: storage.savePatientRefreshToken,
    hasToken: storage.hasPatientRefreshToken,
    rotateToken: storage.rotatePatientRefreshToken,
    revokeToken: storage.revokePatientRefreshToken,
    findById: storage.findPatientUserById,
    refreshEvent: 'PATIENT_TOKEN_REFRESHED',
    logoutEvent: 'PATIENT_LOGOUT',
  },
};

const issueSession = async (cfg, account, req, res, extra = {}) => {
  const payload = cfg.buildPayload(account);
  const token = cfg.signAccess(payload);
  const refreshToken = signRefreshToken({ ...payload, subjectType: cfg.subjectType });
  const expiresAt = new Date(Date.now() + SEVEN_DAYS_MS);
  const csrfToken = generateCsrfToken();

  if (extra.oldTokenHash) {
    await cfg.rotateToken(account._id, extra.oldTokenHash, hashToken(refreshToken), expiresAt);
  } else {
    await cfg.saveToken(account._id, hashToken(refreshToken), expiresAt);
  }

  setAuthCookie(res, cfg.cookieName, refreshToken, cfg.cookiePath, req);
  setCsrfCookie(res, csrfToken, req);

  return { payload, token, csrfToken };
};

const handleSessionRefresh = (kind) => async (req, res, next) => {
  const cfg = SESSION_CONFIG[kind];
  const ip = getClientIp(req);
  try {
    const incomingToken = parseCookies(req)[cfg.cookieName];
    if (!incomingToken) {
      return res.status(401).json({
        success: false,
        message: kind === 'staff' ? 'Refresh session missing. Please sign in again.' : 'Patient refresh session missing.',
        code: 'REFRESH_TOKEN_MISSING',
      });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(incomingToken, cfg.subjectType);
    } catch {
      clearAuthCookie(res, cfg.cookieName, cfg.cookiePath, req);
      return res.status(401).json({
        success: false,
        message:
          kind === 'staff'
            ? 'Invalid or expired refresh session. Please sign in again.'
            : 'Invalid or expired patient refresh session.',
        code: 'INVALID_REFRESH_TOKEN',
      });
    }

    const oldHash = hashToken(incomingToken);
    const isValidStored = await cfg.hasToken(decoded.id, oldHash);
    if (!isValidStored) {
      await cfg.revokeToken(decoded.id);
      clearAuthCookie(res, cfg.cookieName, cfg.cookiePath, req);
      if (kind === 'staff') {
        await recordAudit({
          event: 'REFRESH_TOKEN_REUSE_DETECTED',
          actorId: String(decoded.id),
          actorRole: decoded.role || 'unknown',
          targetType: cfg.targetType,
          targetId: String(decoded.id),
          ip,
          outcome: 'DENIED',
        });
      }
      return res.status(401).json({
        success: false,
        message:
          kind === 'staff'
            ? 'Refresh token has been revoked or rotated. Please sign in again.'
            : 'Patient refresh token revoked or rotated.',
        code: 'REVOKED_REFRESH_TOKEN',
      });
    }

    const account = await cfg.findById(decoded.id);
    if (!account) {
      clearAuthCookie(res, cfg.cookieName, cfg.cookiePath, req);
      return res.status(401).json({
        success: false,
        message: kind === 'staff' ? 'Staff account no longer active.' : 'Patient account not found.',
        code: kind === 'staff' ? 'STAFF_NOT_FOUND' : 'ACCOUNT_NOT_FOUND',
      });
    }

    const { payload, token, csrfToken } = await issueSession(cfg, account, req, res, { oldTokenHash: oldHash });

    await recordAudit({
      event: cfg.refreshEvent,
      actorId: payload.id,
      actorRole: payload.role,
      targetType: cfg.targetType,
      targetId: payload.id,
      ip,
      outcome: 'SUCCESS',
    });

    return res.status(200).json({
      success: true,
      message: 'Session refreshed successfully.',
      token,
      csrfToken,
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      [cfg.userKey]: payload,
    });
  } catch (error) {
    next(error);
  }
};

const handleSessionLogout = (kind) => async (req, res, next) => {
  const cfg = SESSION_CONFIG[kind];
  const ip = getClientIp(req);
  try {
    const incomingToken = parseCookies(req)[cfg.cookieName];
    if (incomingToken) {
      try {
        const decoded = verifyRefreshToken(incomingToken, cfg.subjectType);
        await cfg.revokeToken(decoded.id, hashToken(incomingToken));
        await recordAudit({
          event: cfg.logoutEvent,
          actorId: String(decoded.id),
          actorRole: decoded.role || cfg.subjectType,
          targetType: cfg.targetType,
          targetId: String(decoded.id),
          ip,
          outcome: 'SUCCESS',
        });
      } catch {
      }
    }

    clearAuthCookie(res, cfg.cookieName, cfg.cookiePath, req);
    return res.status(200).json({
      success: true,
      message: kind === 'staff' ? 'Signed out successfully.' : 'Signed out of medication reminders.',
    });
  } catch (error) {
    next(error);
  }
};

const getCsrfToken = (req, res) => {
  const cookies = parseCookies(req);
  const csrfToken = cookies[CSRF_COOKIE_NAME] || generateCsrfToken();
  setCsrfCookie(res, csrfToken, req);
  return res.status(200).json({ success: true, csrfToken });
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
    if (!staff) staff = await storage.findStaffByRole(identifier);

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
    const { payload, token, csrfToken } = await issueSession(SESSION_CONFIG.staff, staff, req, res);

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

    const created = await storage.createPatientUser({ name: name.trim(), identifier: cleanId, password });
    const { payload, token, csrfToken } = await issueSession(SESSION_CONFIG.patient, created, req, res);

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
    const { payload, token, csrfToken } = await issueSession(SESSION_CONFIG.patient, user, req, res);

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

const getMe = async (req, res) => res.status(200).json({ success: true, user: req.user });

const getAuditLogs = async (req, res, next) => {
  try {
    const logs = await getRecentAuditLogs(req.query.limit);
    return res.status(200).json({ success: true, count: logs.length, data: logs });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCsrfToken,
  login,
  refresh: handleSessionRefresh('staff'),
  logout: handleSessionLogout('staff'),
  changePassword,
  patientRegister,
  patientLogin,
  patientRefresh: handleSessionRefresh('patient'),
  patientLogout: handleSessionLogout('patient'),
  getMe,
  getAuditLogs,
};
