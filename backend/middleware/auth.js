const jwt = require('jsonwebtoken');
const crypto = require('crypto');

let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  if (process.env.NODE_ENV === 'test') {
    JWT_SECRET = 'test_suite_jwt_secret_key_fixed_length_64_bytes_entropy_abc123';
  } else {
    JWT_SECRET = crypto.randomBytes(32).toString('hex');
    console.warn('⚠️ [SECURITY NOTICE] JWT_SECRET environment variable is not set. A secure random runtime secret was generated.');
  }
}

const JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  crypto.createHash('sha256').update(`${JWT_SECRET}_meditrack_refresh_secret`).digest('hex');

const JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

const signAccessToken = (payload) => {
  return jwt.sign({ ...payload, type: 'access' }, JWT_SECRET, {
    expiresIn: JWT_ACCESS_EXPIRES_IN,
  });
};

const signRefreshToken = (payload) => {
  return jwt.sign(
    { id: payload.id, username: payload.username, role: payload.role, type: 'refresh', jti: crypto.randomUUID() },
    JWT_REFRESH_SECRET,
    { expiresIn: JWT_REFRESH_EXPIRES_IN }
  );
};

const verifyRefreshToken = (token) => {
  const decoded = jwt.verify(token, JWT_REFRESH_SECRET);
  if (decoded.type !== 'refresh') {
    const err = new Error('Invalid refresh token type.');
    err.name = 'JsonWebTokenError';
    throw err;
  }
  return decoded;
};

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];

  if (!authHeader) {
    return res.status(401).json({
      success: false,
      message: 'Access denied. Authentication token is missing.',
      code: 'AUTH_TOKEN_MISSING',
    });
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return res.status(401).json({
      success: false,
      message: 'Invalid authorization header format. Expected format: Bearer <token>',
      code: 'MALFORMED_AUTH_HEADER',
    });
  }

  const token = parts[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Your session has expired. Please sign in again.',
        code: 'TOKEN_EXPIRED',
        expiredAt: error.expiredAt,
      });
    }

    if (error.name === 'JsonWebTokenError' || error.name === 'SyntaxError' || error instanceof SyntaxError) {
      return res.status(401).json({
        success: false,
        message: 'Invalid security token provided.',
        code: 'INVALID_TOKEN',
      });
    }

    return res.status(401).json({
      success: false,
      message: 'Token verification failed.',
      code: 'AUTH_FAILED',
    });
  }
};

module.exports = {
  authenticateToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  JWT_SECRET,
  JWT_REFRESH_SECRET,
  JWT_ACCESS_EXPIRES_IN,
  JWT_REFRESH_EXPIRES_IN,
};
