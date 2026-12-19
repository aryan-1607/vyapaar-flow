const ApiError = require('../utils/ApiError');

const notFound = (req, _res, next) =>
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, _req, res, _next) => {
  let status = err.status || 500;
  let message = err.message;
  let code = err.code;

  if (err.code === '23505') {
    status = 409;
    message = 'Already exists (duplicate value)';
    code = 'CONFLICT';
  } else if (err.code === '23514') {
    status = 400;
    message = 'Value violates a database constraint';
    code = 'CONSTRAINT_VIOLATION';
  } else if (err.code === '23503') {
    status = 409;
    message = 'Record is referenced by other data';
    code = 'CONFLICT';
  } else if (err.code === '22P02') {
    status = 400;
    message = 'Invalid id or input format';
    code = 'VALIDATION_ERROR';
  } else if (err.code === '22007' || err.code === '22008') {
    // F9: Invalid date/time format or out-of-range date
    status = 400;
    message = 'Invalid date or time value';
    code = 'VALIDATION_ERROR';
  } else if (err.code === '22003') {
    // F10: Numeric value out of range / overflow
    status = 400;
    message = 'Numeric value is out of allowed range';
    code = 'VALIDATION_ERROR';
  } else if (err.code === '22001') {
    status = 400;
    message = 'Input text is too long';
    code = 'VALIDATION_ERROR';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Invalid JSON request body';
    code = 'VALIDATION_ERROR';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request payload is too large';
    code = 'PAYLOAD_TOO_LARGE';
  }

  if (status >= 500) {
    console.error(err);
    if (!err.status) {
      message = 'Internal server error';
      code = 'INTERNAL_ERROR';
    }
  }

  if (err.retryAfterSeconds) {
    res.setHeader('Retry-After', String(err.retryAfterSeconds));
  }

  const payload = { code: code || 'ERROR', message };
  if (err.retryAfterSeconds) payload.retryAfterSeconds = err.retryAfterSeconds;
  res.status(status).json({ success: false, error: payload });
};

module.exports = { notFound, errorHandler };
