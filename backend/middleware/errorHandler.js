const errorHandler = (err, req, res, next) => {
  console.error('[Internal Error Handler]', {
    name: err.name,
    code: err.code,
    url: req.originalUrl,
    method: req.method,
  });

  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      message: 'Request payload exceeds the maximum allowed size limit.',
      code: 'PAYLOAD_TOO_LARGE',
    });
  }

  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({
      success: false,
      message: 'Malformed JSON request payload.',
      code: 'MALFORMED_JSON',
    });
  }

  if (err.message && err.message.includes('CORS')) {
    return res.status(403).json({
      success: false,
      message: 'Cross-origin request blocked by security policy.',
      code: 'CORS_BLOCKED',
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: 'Invalid resource identifier format.',
      code: 'INVALID_ID_FORMAT',
    });
  }

  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      message: 'A record with this identifier already exists.',
      code: 'DUPLICATE_KEY_ERROR',
    });
  }

  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((val) => val.message);
    return res.status(400).json({
      success: false,
      message: 'Database schema validation failed.',
      errors,
      code: 'SCHEMA_VALIDATION_ERROR',
    });
  }

  const statusCode = err.statusCode || 500;
  return res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500
        ? 'An unexpected server error occurred. Please contact the clinic administrator.'
        : err.message,
    code: err.code || 'INTERNAL_SERVER_ERROR',
  });
};

module.exports = errorHandler;
