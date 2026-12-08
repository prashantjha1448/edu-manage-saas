const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const isDangerousKey = (key) =>
  FORBIDDEN_KEYS.has(key) || key.startsWith('$') || key.includes('.');

/**
 * Recursively strips prototype-pollution and Mongo-style operator keys ($ / .)
 * from plain objects and arrays in-place, compatible with Express 5 getters.
 */
export const sanitizeValueInPlace = (value, seen = new WeakSet()) => {
  if (!value || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value) || value instanceof Date || value instanceof RegExp) {
    return value;
  }
  if (seen.has(value)) return value;
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      sanitizeValueInPlace(value[i], seen);
    }
    return value;
  }

  for (const key of Object.keys(value)) {
    if (isDangerousKey(key)) {
      delete value[key];
      continue;
    }
    sanitizeValueInPlace(value[key], seen);
  }

  return value;
};

/**
 * Express 5-safe input sanitization middleware.
 * Mutates req.body, req.params, and req.query contents in-place without reassigning getters.
 */
export const sanitizeInputs = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    sanitizeValueInPlace(req.body);
  }
  if (req.params && typeof req.params === 'object') {
    sanitizeValueInPlace(req.params);
  }
  if (req.query && typeof req.query === 'object') {
    sanitizeValueInPlace(req.query);
  }
  next();
};
