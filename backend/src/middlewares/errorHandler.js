import { ApiError } from '../utils/ApiError.js';
import { sanitizeLogMessage } from '../utils/logger.js';
import { recordErrorEvent } from '../modules/platform/platform.repository.js';

export const notFound = (req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.originalUrl}`));
};

export const errorHandler = (err, req, res, _next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  const errors = err.errors || [];

  // Map validation, malformed JSON, ORM & common PostgreSQL errors to clean HTTP status codes
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    statusCode = 400;
    message = 'Malformed JSON payload';
  } else if (err.name === 'ZodError') {
    statusCode = 400;
    message = 'Validation failed';
    const validationErrors = (err.issues || []).map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return res.status(400).json({
      success: false,
      message,
      errors: validationErrors,
    });
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path || 'resource'} identifier`;
  } else if (err.code === '23505' || err.code === '23P01') {
    statusCode = 409;
    message =
      err.code === '23P01'
        ? 'Conflicting overlapping date or schedule range'
        : 'Duplicate value: record already exists';
  } else if (err.code === '23503') {
    statusCode = 400;
    message = 'Invalid reference: related record not found';
  } else if (
    err.code === 'ENOTFOUND' ||
    err.code === 'EAI_AGAIN' ||
    err.code === 'ETIMEDOUT' ||
    err.code === 'ECONNRESET' ||
    err.code === 'ECONNREFUSED'
  ) {
    statusCode = 503;
    message = 'Database connection temporarily unavailable. Please check internet/DNS and retry.';
  } else if (err.code === '23502' || err.code === '22P02' || err.code === '23514') {
    statusCode = 400;
    message =
      err.code === '23514'
        ? 'Invalid input value: constraint check failed'
        : 'Invalid input data';
  }

  if (statusCode >= 500) {
    const safeMsg = sanitizeLogMessage(err?.message || 'Unexpected error');
    const rawSchoolId = req?.schoolId ?? req?.params?.schoolId;
    const numericSchoolId = Number(rawSchoolId);
    const resolvedSchoolId =
      Number.isInteger(numericSchoolId) && numericSchoolId > 0 ? numericSchoolId : null;
    console.error('[ERROR]', safeMsg);
    if (process.env.NODE_ENV !== 'test') {
      Promise.resolve(
        recordErrorEvent({
          schoolId: resolvedSchoolId,
          route: req?.originalUrl || req?.url || 'unknown',
          method: req?.method || 'GET',
          statusCode,
          message: safeMsg.slice(0, 500),
          requestId: req?.requestId || null,
        })
      ).catch(() => {});
    }
    if (process.env.NODE_ENV === 'production') {
      message = 'Internal server error';
    }
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(errors.length > 0 && { errors }),
    ...(process.env.NODE_ENV !== 'production' && {
      stack: err.stack ? sanitizeLogMessage(err.stack) : undefined,
    }),
  });
};