import crypto from 'crypto';

const SENSITIVE_KEY_PATTERN =
  /^(password|password_hash|currentPassword|newPassword|token|accessToken|refreshToken|secret|jwt|authorization|cookie|set-cookie|razorpay_signature|webhook_secret|database_url|neon_database_url|mongodb_uri|redis_url|cloudinary_api_secret|api_secret|smtp_pass|resend_api_key)$/i;

const SECRET_STRING_PATTERNS = [
  /Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi,
  /Bearer\s+\S+/gi,
  /(postgres(?:ql)?|mongodb(?:\+srv)?|rediss?):\/\/[^\s"']+/gi,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
];

/**
 * Masks sensitive keys recursively in plain objects/arrays for safe logging.
 */
export const maskSecrets = (value, depth = 0) => {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeLogMessage(value);
  if (Array.isArray(value)) return value.map((item) => maskSecrets(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY_PATTERN.test(k) ? '[REDACTED]' : maskSecrets(v, depth + 1);
    }
    return out;
  }
  return value;
};

/**
 * Scrubs Bearer tokens, JWTs, and DB/Redis connection strings from log messages.
 */
export const sanitizeLogMessage = (input) => {
  if (typeof input !== 'string') return String(input ?? '');
  let sanitized = input;
  for (const pattern of SECRET_STRING_PATTERNS) {
    sanitized = sanitized.replace(pattern, '[REDACTED]');
  }
  return sanitized;
};

/**
 * Structured HTTP request logger that omits authorization headers, cookies, and request secrets.
 */
export const requestLogger = (req, res, next) => {
  const start = process.hrtime.bigint();
  const requestId = req.headers['x-request-id'] || crypto.randomUUID();
  req.requestId = String(requestId);
  res.setHeader('X-Request-Id', req.requestId);

  res.on('finish', () => {
    if (process.env.NODE_ENV === 'test' && process.env.VERBOSE_TEST_LOGS !== '1') {
      return;
    }
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const entry = {
      level: res.statusCode >= 500 ? 'error' : 'info',
      requestId: req.requestId,
      method: req.method,
      path: sanitizeLogMessage(req.originalUrl.split('?')[0]),
      statusCode: res.statusCode,
      durationMs: Number(durationMs.toFixed(2)),
      ip: req.ip,
    };
    console.log(JSON.stringify(entry));
  });

  next();
};

const emitLog = (level, message, meta = {}) => {
  if (process.env.NODE_ENV === 'test' && process.env.VERBOSE_TEST_LOGS !== '1') {
    return;
  }
  const safeEntry = {
    level,
    message: sanitizeLogMessage(message),
    ...(meta && Object.keys(meta).length > 0 ? { meta: maskSecrets(meta) } : {}),
  };
  const writer = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  writer(JSON.stringify(safeEntry));
};

export const logger = {
  info: (message, meta) => emitLog('info', message, meta),
  warn: (message, meta) => emitLog('warn', message, meta),
  error: (message, meta) => emitLog('error', message, meta),
};
