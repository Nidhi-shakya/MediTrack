const crypto = require('crypto');

const CSRF_COOKIE_NAME = 'meditrack_csrf_token';

const getAllowedOrigins = () => {
  const configured = [
    process.env.CLIENT_URL,
    process.env.ALLOWED_ORIGINS,
    process.env.RENDER_EXTERNAL_URL,
  ]
    .filter(Boolean)
    .flatMap((entry) => entry.split(','))
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    configured.push(
      'http://localhost:3000',
      'http://localhost:5173',
      'http://localhost:5000',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:5000'
    );
  }

  return [...new Set(configured)];
};

const isOriginAllowed = (origin) => {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  return getAllowedOrigins().includes(normalized);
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

const isSecureCookieEnv = (req) => {
  if (process.env.COOKIE_SECURE === 'false') return false;
  if (req?.secure) return true;
  if (req?.headers?.['x-forwarded-proto'] === 'https') return true;
  if (process.env.NODE_ENV === 'production') return true;
  return false;
};

const generateCsrfToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

const setCsrfCookie = (res, token, req = null) => {
  const isSecure = isSecureCookieEnv(req);
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure: isSecure,
    sameSite: isSecure ? 'none' : 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};

const clearCsrfCookie = (res, req = null) => {
  const isSecure = isSecureCookieEnv(req);
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: isSecure,
    sameSite: isSecure ? 'none' : 'lax',
    path: '/',
  });
};

const safeTokensEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) {
    return false;
  }
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
};

const csrfProtection = (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !isOriginAllowed(origin)) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Untrusted request origin.',
      code: 'CSRF_ORIGIN_BLOCKED',
    });
  }

  const cookies = parseCookies(req);
  const cookieToken = cookies[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'];

  if (!safeTokensEqual(cookieToken, headerToken)) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Invalid or missing CSRF token.',
      code: 'CSRF_TOKEN_INVALID',
    });
  }

  next();
};

module.exports = {
  CSRF_COOKIE_NAME,
  getAllowedOrigins,
  isOriginAllowed,
  parseCookies,
  isSecureCookieEnv,
  generateCsrfToken,
  setCsrfCookie,
  clearCsrfCookie,
  csrfProtection,
};
