import rateLimit, { MemoryStore } from 'express-rate-limit';
import { getRedisClient, isRedisReady } from '../config/redis.js';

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
}) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    passOnStoreError: true,
    validate: { singleCount: false },
    store: createHybridRateLimitStore({ prefix }),
    message: {
      success: false,
      message,
    },
  });
