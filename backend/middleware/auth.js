const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const getJwtSecrets = () => {
  let accessSecret = process.env.JWT_SECRET;
  let refreshSecret = process.env.JWT_REFRESH_SECRET;

  if (process.env.NODE_ENV === 'production') {
    if (!accessSecret || accessSecret.length < 32) {
      throw new Error('FATAL: JWT_SECRET must be set to a strong secret (at least 32 characters) in production.');
    }
    if (!refreshSecret || refreshSecret.length < 32) {
      throw new Error('FATAL: JWT_REFRESH_SECRET must be set to a strong secret (at least 32 characters) in production.');
    }
  }

  if (!accessSecret) {
    if (process.env.NODE_ENV === 'test') {
      accessSecret = 'test_suite_jwt_secret_key_fixed_length_64_bytes_entropy_abc123';
    } else {
      accessSecret = crypto.randomBytes(48).toString('hex');
      console.warn('⚠️ [SECURITY NOTICE] JWT_SECRET not set. Ephemeral runtime secret generated for non-production mode.');
    }
  }

  if (!refreshSecret) {
    if (process.env.NODE_ENV === 'test') {
      refreshSecret = 'test_suite_jwt_refresh_secret_key_fixed_length_64_bytes_entropy_xyz';
    } else {
      refreshSecret = crypto.randomBytes(48).toString('hex');
    }
  }

  return { accessSecret, refreshSecret };
};

const { accessSecret: JWT_SECRET, refreshSecret: JWT_REFRESH_SECRET } = getJwtSecrets();

const JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

const signAccessToken = (payload) => {
  return jwt.sign(
    {
      id: String(payload.id),
      username: payload.username,
      role: payload.role,
      name: payload.name,
      type: 'access',
    },
    JWT_SECRET,
    {
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      issuer: 'meditrack-api',
    }
  );
};

const signPatientToken = (payload) => {
  return jwt.sign(
    {
      id: String(payload.id),
      identifier: payload.identifier,
      name: payload.name,
      role: 'patient',
      type: 'patient',
    },
    JWT_SECRET,
    {
      expiresIn: JWT_ACCESS_EXPIRES_IN,
      issuer: 'meditrack-api',
    }
  );
};

const signRefreshToken = (payload) => {
  return jwt.sign(
    {
      id: String(payload.id),
      username: payload.username || payload.identifier,
      role: payload.role,
      subjectType: payload.subjectType || 'staff',
      type: 'refresh',
      jti: crypto.randomUUID(),
    },
    JWT_REFRESH_SECRET,
    {
      expiresIn: JWT_REFRESH_EXPIRES_IN,
      issuer: 'meditrack-api',
    }
  );
};

const verifyRefreshToken = (token, expectedSubjectType = null) => {
  const decoded = jwt.verify(token, JWT_REFRESH_SECRET, { issuer: 'meditrack-api' });
  if (decoded.type !== 'refresh') {
    const err = new Error('Invalid refresh token type.');
    err.name = 'JsonWebTokenError';
    throw err;
  }
  if (expectedSubjectType && decoded.subjectType !== expectedSubjectType) {
    const err = new Error('Invalid refresh token subject.');
    err.name = 'JsonWebTokenError';
    throw err;
  }
  return decoded;
};

const extractBearerToken = (req) => {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];
  if (!authHeader) return { error: 'AUTH_TOKEN_MISSING', message: 'Access denied. Authentication token is missing.' };

  const parts = String(authHeader).split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    return {
      error: 'MALFORMED_AUTH_HEADER',
      message: 'Invalid authorization header format. Expected format: Bearer <token>',
    };
  }
  return { token: parts[1] };
};

const handleJwtError = (res, error) => {
  if (error.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      message: 'Your session has expired. Please sign in again.',
      code: 'TOKEN_EXPIRED',
      expiredAt: error.expiredAt,
    });
  }

  return res.status(401).json({
    success: false,
    message: 'Invalid security token provided.',
    code: 'INVALID_TOKEN',
  });
};

const authenticateToken = async (req, res, next) => {
  const extracted = extractBearerToken(req);
  if (extracted.error) {
    return res.status(401).json({
      success: false,
      message: extracted.message,
      code: extracted.error,
    });
  }

  try {
    const decoded = jwt.verify(extracted.token, JWT_SECRET, { issuer: 'meditrack-api' });
    if (decoded.type !== 'access' || !['reception', 'doctor'].includes(decoded.role)) {
      return res.status(401).json({
        success: false,
        message: 'Invalid access token type or role.',
        code: 'INVALID_TOKEN_TYPE',
      });
    }

    const storage = require('../services/storageService');
    const staff = await storage.findStaffById(decoded.id);
    if (!staff) {
      return res.status(401).json({
        success: false,
        message: 'Staff account is inactive or no longer exists.',
        code: 'ACCOUNT_INACTIVE',
      });
    }

    if (staff.passwordChangedAt) {
      const changedSec = Math.floor(new Date(staff.passwordChangedAt).getTime() / 1000);
      if (decoded.iat < changedSec) {
        return res.status(401).json({
          success: false,
          message: 'Credentials were changed. Please sign in again.',
          code: 'TOKEN_REVOKED',
        });
      }
    }

    req.user = {
      id: String(staff._id),
      username: staff.username,
      role: staff.role,
      name: staff.name,
      type: 'access',
    };
    next();
  } catch (error) {
    return handleJwtError(res, error);
  }
};

const authenticateMedicationUser = async (req, res, next) => {
  const extracted = extractBearerToken(req);
  if (extracted.error) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required to access medication reminders.',
      code: extracted.error,
    });
  }

  try {
    const decoded = jwt.verify(extracted.token, JWT_SECRET, { issuer: 'meditrack-api' });
    if (!['patient', 'access'].includes(decoded.type)) {
      return res.status(401).json({
        success: false,
        message: 'Invalid token type for medication access.',
        code: 'INVALID_TOKEN_TYPE',
      });
    }

    const storage = require('../services/storageService');
    if (decoded.type === 'patient') {
      const patientUser = await storage.findPatientUserById(decoded.id);
      if (!patientUser) {
        return res.status(401).json({
          success: false,
          message: 'Patient reminder account not found or inactive.',
          code: 'ACCOUNT_INACTIVE',
        });
      }
      req.authUser = {
        id: String(patientUser._id),
        name: patientUser.name,
        role: 'patient',
        type: 'patient',
      };
    } else {
      const staff = await storage.findStaffById(decoded.id);
      if (!staff) {
        return res.status(401).json({
          success: false,
          message: 'Staff account not found or inactive.',
          code: 'ACCOUNT_INACTIVE',
        });
      }
      req.authUser = {
        id: String(staff._id),
        name: staff.name,
        role: staff.role,
        type: 'access',
      };
    }

    next();
  } catch (error) {
    return handleJwtError(res, error);
  }
};

module.exports = {
  authenticateToken,
  authenticateMedicationUser,
  signAccessToken,
  signPatientToken,
  signRefreshToken,
  verifyRefreshToken,
  JWT_SECRET,
  JWT_REFRESH_SECRET,
  JWT_ACCESS_EXPIRES_IN,
  JWT_REFRESH_EXPIRES_IN,
};
