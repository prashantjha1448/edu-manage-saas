import rateLimit, { MemoryStore, ipKeyGenerator } from 'express-rate-limit';
import { getRedisClient, isRedisReady } from '../config/redis.js';
import { verifyAccessToken } from './jwt.js';

export const getVerifiedAuthSubject = (req) => {
  if (req?.user?.id) {
    const schoolId = req.schoolId || req.params?.schoolId || null;
    return { userId: req.user.id, schoolId: schoolId ? String(schoolId) : null };
  }
  const header = req?.headers?.authorization;
  if (!header || typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return null;
  }
  try {
    const decoded = verifyAccessToken(header.slice(7).trim());
    if (!decoded?.userId) return null;
    const match = String(req.originalUrl || req.url || '').match(/\/schools\/(\d+)/);
    const schoolId = req.params?.schoolId || match?.[1] || req.headers?.['x-school-id'] || null;
    return { userId: decoded.userId, schoolId: schoolId ? String(schoolId) : null };
  } catch {
    return null;
  }
};

export const resolveRateLimitKey = (req, keyScope = 'ip') => {
  const safeIp = ipKeyGenerator(req.ip || '127.0.0.1');
  if (keyScope === 'tenant-user') {
    const subject = getVerifiedAuthSubject(req);
    if (subject?.userId) {
      return `school:${subject.schoolId || 'global'}:user:${subject.userId}`;
    }
    const match = String(req.originalUrl || req.url || '').match(/\/schools\/(\d+)/);
    const schoolId = req.params?.schoolId || match?.[1] || 'global';
    return `school:${schoolId}:ip:${safeIp}`;
  }
  return `ip:${safeIp}`;
};

export const createHybridRateLimitStore = ({
  prefix = 'rl',
  getClient = getRedisClient,
} = {}) => {
  const fallback = new MemoryStore();
  let windowMs = 15 * 60 * 1000;

  return {
    init(options) {
      windowMs = options.windowMs;
      fallback.init?.(options);
    },

    async increment(key) {
      const redis = getClient();
      if (!redis || !isRedisReady(redis)) {
        const res = await fallback.increment(key);
        return { totalHits: res.totalHits, resetTime: res.resetTime };
      }

      const redisKey = `${prefix}:${key}`;
      try {
        const results = await redis.multi().incr(redisKey).pttl(redisKey).exec();
        const totalHits = Number(results?.[0]?.[1] ?? 1);
        let ttlMs = Number(results?.[1]?.[1] ?? -1);

        if (ttlMs < 0) {
          await redis.pexpire(redisKey, windowMs);
          ttlMs = windowMs;
        }

        return {
          totalHits,
          resetTime: new Date(Date.now() + ttlMs),
        };
      } catch {
        const res = await fallback.increment(key);
        return { totalHits: res.totalHits, resetTime: res.resetTime };
      }
    },

    async decrement(key) {
      const redis = getClient();
      if (!redis || !isRedisReady(redis)) {
        return fallback.decrement(key);
      }

      try {
        await redis.decr(`${prefix}:${key}`);
      } catch {
        return fallback.decrement(key);
      }
    },

    async resetKey(key) {
      const redis = getClient();
      if (redis && isRedisReady(redis)) {
        await redis.del(`${prefix}:${key}`).catch(() => {});
      }
      return fallback.resetKey(key);
    },
  };
};

export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 100,
  prefix = 'rl',
  message = 'Too many requests. Please try again later.',
  keyScope = 'ip',
  skip,
} = {}) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    passOnStoreError: true,
    validate: { singleCount: false },
    keyGenerator: (req) => resolveRateLimitKey(req, keyScope),
    ...(skip ? { skip } : {}),
    store: createHybridRateLimitStore({ prefix }),
    handler: (req, res, _next, options) => {
      const resetMs = req.rateLimit?.resetTime
        ? new Date(req.rateLimit.resetTime).getTime()
        : Date.now() + (options?.windowMs || windowMs);
      const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message: `${message} Please retry in ${retryAfterSeconds}s.`,
        retryAfterSeconds,
      });
    },
  });
