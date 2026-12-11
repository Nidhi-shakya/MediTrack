const escapeRegex = (str) => {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

const stripUnsafeHtml = (value) => {
  return value
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\/\s*script\s*>/gi, '')
    .replace(/[<>]/g, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/on\w+\s*=/gi, '');
};

const sanitizeValue = (input) => {
  if (typeof input === 'string') {
    return stripUnsafeHtml(input);
  }

  if (Array.isArray(input)) {
    return input.map((item) => sanitizeValue(item));
  }

  if (input && typeof input === 'object') {
    const clean = {};
    for (const [key, val] of Object.entries(input)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      clean[key] = sanitizeValue(val);
    }
    return clean;
  }

  return input;
};

const sanitizeRequest = (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeValue(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeValue(req.params);
  }
  next();
};

module.exports = {
  sanitizeRequest,
  sanitizeValue,
  escapeRegex,
};
