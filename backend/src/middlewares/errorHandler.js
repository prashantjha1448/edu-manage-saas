import { ApiError } from '../utils/ApiError.js';

export const notFound = (req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.originalUrl}`));
};

export const errorHandler = (err, _req, res, _next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  const errors = err.errors || [];

  // Map validation, ORM & common PostgreSQL errors to clean HTTP status codes
  if (err.name === 'ZodError') {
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
  }

  if (err.name === 'CastError') {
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
  } else if (err.code === '23502' || err.code === '22P02') {
    statusCode = 400;
    message = 'Invalid input data';
  }

  if (statusCode >= 500) {
    console.error('[ERROR]', err);
    if (process.env.NODE_ENV === 'production') {
      message = 'Internal server error';
    }
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(errors.length > 0 && { errors }),
    ...(process.env.NODE_ENV !== 'production' && { stack: err.stack }),
  });
};