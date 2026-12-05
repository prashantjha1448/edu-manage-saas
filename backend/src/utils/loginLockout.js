import { ApiError } from './ApiError.js';
import { getRedisClient, isRedisReady } from '../config/redis.js';

export const DEFAULT_MAX_FAILED_ATTEMPTS = 6;
export const DEFAULT_LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

/**
 * Hybrid Redis + in-memory login brute-force tracker.
 * Allows up to maxFailedAttempts (default 6) failed tries, then locks subsequent tries for windowMs.
 */
export const createLoginLockout = ({
  maxFailedAttempts = DEFAULT_MAX_FAILED_ATTEMPTS,
  windowMs = DEFAULT_LOCKOUT_WINDOW_MS,
  prefix = 'lockout:login',
  getClient = getRedisClient,
} = {}) => {
  const memoryStore = new Map();

  const normalizeKey = (identifier) =>
    `${prefix}:${String(identifier || '').trim().toLowerCase()}`;

  const assertNotLocked = async (identifier) => {
    const key = normalizeKey(identifier);
    const redis = getClient();

    if (redis && isRedisReady(redis)) {
      try {
        const count = Number((await redis.get(key)) || 0);
        if (count >= maxFailedAttempts) {
          throw new ApiError(
            429,
            'Too many failed login attempts. Account temporarily locked for 15 minutes.'
          );
        }
        return;
      } catch (err) {
        if (err instanceof ApiError) throw err;
      }
    }

    const entry = memoryStore.get(key);
    if (!entry) return;
    if (Date.now() > entry.expiresAt) {
      memoryStore.delete(key);
      return;
    }
    if (entry.count >= maxFailedAttempts) {
      throw new ApiError(
        429,
        'Too many failed login attempts. Account temporarily locked for 15 minutes.'
      );
    }
  };

  const recordFailure = async (identifier) => {
    const key = normalizeKey(identifier);
    const redis = getClient();

    if (redis && isRedisReady(redis)) {
      try {
        const results = await redis.multi().incr(key).pttl(key).exec();
        const count = Number(results?.[0]?.[1] ?? 1);
        const ttlMs = Number(results?.[1]?.[1] ?? -1);
        if (ttlMs < 0) {
          await redis.pexpire(key, windowMs);
        }
        return count;
      } catch {
        // Fall through to memory store on Redis failure
      }
    }

    const now = Date.now();
    const existing = memoryStore.get(key);
    if (!existing || now > existing.expiresAt) {
      memoryStore.set(key, { count: 1, expiresAt: now + windowMs });
      return 1;
    }
    existing.count += 1;
    return existing.count;
  };

  const clearFailures = async (identifier) => {
    const key = normalizeKey(identifier);
    const redis = getClient();
    if (redis && isRedisReady(redis)) {
      await redis.del(key).catch(() => {});
    }
    memoryStore.delete(key);
  };

  return {
    assertNotLocked,
    recordFailure,
    clearFailures,
  };
};

export const loginLockout = createLoginLockout();
