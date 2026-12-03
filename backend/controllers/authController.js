const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const storage = require('../services/storageService');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  JWT_ACCESS_EXPIRES_IN,
  JWT_REFRESH_EXPIRES_IN,
} = require('../middleware/auth');

const REFRESH_COOKIE_NAME = 'meditrack_refresh_token';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const hashToken = (token) => {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
};

const parseCookies = (req) => {
  const header = req.headers?.cookie;
  if (!header) return {};
  return header.split(';').reduce((acc, part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return acc;
    const key = decodeURIComponent(part.slice(0, idx).trim());
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    acc[key] = val;
    return acc;
  }, {});
};

const setRefreshCookie = (res, token) => {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/auth',
    maxAge: SEVEN_DAYS_MS,
  });
};

const clearRefreshCookie = (res) => {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/auth',
  });
};

const buildUserPayload = (staff) => ({
  id: staff._id,
  username: staff.username,
  role: staff.role,
  name: staff.name,
});

const login = async (req, res, next) => {
  try {
    const { pin, password, role, username } = req.body;
    const credential = password || pin;

    if (!credential) {
      return res.status(400).json({
        success: false,
        message: 'Security PIN or password is required.',
        code: 'MISSING_CREDENTIALS',
      });
    }

    const identifier = username || role || 'reception';
    let staff = await storage.findStaffByUsername(identifier);

    if (!staff) {
      staff = await storage.findStaffByRole(identifier);
    }

    if (!staff) {
      return res.status(401).json({
        success: false,
        message: 'Invalid staff credentials or unrecognized role.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    const isMatch = await bcrypt.compare(String(credential).trim(), staff.passwordHash);

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Authentication failed: Incorrect security PIN.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    const payload = buildUserPayload(staff);
    const token = signAccessToken(payload);
    const refreshToken = signRefreshToken(payload);
    const expiresAt = new Date(Date.now() + SEVEN_DAYS_MS);

    await storage.saveRefreshToken(staff._id, hashToken(refreshToken), expiresAt);
    setRefreshCookie(res, refreshToken);

    return res.status(200).json({
      success: true,
      message: `Staff authenticated successfully as ${staff.role.toUpperCase()}.`,
      token,
      refreshToken,
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      refreshExpiresIn: JWT_REFRESH_EXPIRES_IN,
      user: payload,
    });
  } catch (error) {
    next(error);
  }
};

const refresh = async (req, res, next) => {
  try {
    const cookies = parseCookies(req);
    const incomingToken = req.body?.refreshToken || cookies[REFRESH_COOKIE_NAME];

    if (!incomingToken) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token is missing. Please sign in again.',
        code: 'REFRESH_TOKEN_MISSING',
      });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(incomingToken);
    } catch (err) {
      clearRefreshCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired refresh token. Please sign in again.',
        code: 'INVALID_REFRESH_TOKEN',
      });
    }

    const oldHash = hashToken(incomingToken);
    const isValidStored = await storage.hasRefreshToken(decoded.id, oldHash);

    if (!isValidStored) {
      clearRefreshCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Refresh token has been revoked or rotated. Please sign in again.',
        code: 'REVOKED_REFRESH_TOKEN',
      });
    }

    const staff = await storage.findStaffById(decoded.id);
    if (!staff) {
      clearRefreshCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Staff account no longer active.',
        code: 'STAFF_NOT_FOUND',
      });
    }

    const payload = buildUserPayload(staff);
    const newAccessToken = signAccessToken(payload);
    const newRefreshToken = signRefreshToken(payload);
    const newExpiresAt = new Date(Date.now() + SEVEN_DAYS_MS);

    await storage.rotateRefreshToken(staff._id, oldHash, hashToken(newRefreshToken), newExpiresAt);
    setRefreshCookie(res, newRefreshToken);

    return res.status(200).json({
      success: true,
      message: 'Session refreshed successfully.',
      token: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      refreshExpiresIn: JWT_REFRESH_EXPIRES_IN,
      user: payload,
    });
  } catch (error) {
    next(error);
  }
};

const logout = async (req, res, next) => {
  try {
    const cookies = parseCookies(req);
    const incomingToken = req.body?.refreshToken || cookies[REFRESH_COOKIE_NAME];

    if (incomingToken) {
      try {
        const decoded = verifyRefreshToken(incomingToken);
        await storage.revokeRefreshToken(decoded.id, hashToken(incomingToken));
      } catch (e) {
      }
    } else if (req.user?.id) {
      await storage.revokeRefreshToken(req.user.id);
    }

    clearRefreshCookie(res);
    return res.status(200).json({
      success: true,
      message: 'Signed out successfully.',
    });
  } catch (error) {
    next(error);
  }
};

const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || String(newPassword).trim().length < 4) {
      return res.status(400).json({
        success: false,
        message: 'Current credential and a new PIN/password of at least 4 characters are required.',
        code: 'INVALID_PASSWORD_INPUT',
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
      return res.status(401).json({
        success: false,
        message: 'Current PIN or password is incorrect.',
        code: 'INVALID_CURRENT_PASSWORD',
      });
    }

    await storage.updateStaffPassword(staff._id, newPassword);
    clearRefreshCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Security credential updated and bcrypt-hashed successfully. Please sign in again.',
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

module.exports = {
  login,
  refresh,
  logout,
  changePassword,
  getMe,
};
