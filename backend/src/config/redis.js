import Redis from 'ioredis';
import { sanitizeLogMessage } from '../utils/logger.js';

let redisClient = null;

export const connectRedis = async ({ retries = 3, delayMs = 1500 } = {}) => {
  const url = process.env.REDIS_URL;
  if (!url) {
    console.warn('REDIS_URL not set — Redis caching disabled (using direct DB queries).');
    return null;
  }

  if (redisClient && redisClient.status !== 'end') {
    return redisClient;
  }

  redisClient = new Redis(url, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: true,
    connectTimeout: 10000,
    retryStrategy: (times) => Math.min(times * 500, 10000),
  });

  redisClient.on('error', (err) => {
    console.warn('[Redis] connection error:', sanitizeLogMessage(err?.message || 'Unknown error'));
  });

  redisClient.on('reconnecting', (delay) => {
    console.warn(`[Redis] reconnecting in ${delay}ms...`);
  });

  redisClient.on('ready', () => {
    console.log('[Redis] ready');
  });

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      if (redisClient.status === 'wait') {
        await redisClient.connect();
      }
      await redisClient.ping();
      console.log('[Redis] connected successfully');
      return redisClient;
    } catch (err) {
      const safeErr = sanitizeLogMessage(err?.message || 'Unknown error');
      if (attempt >= retries) {
        console.warn(`[Redis] connection failed (falling back to DB): ${safeErr}`);
        return redisClient;
      }
      console.warn(`[Redis] startup retry ${attempt}/${retries}: ${safeErr}`);
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }

  return redisClient;
};

export const getRedisClient = () => redisClient;

export const isRedisReady = (client = redisClient) =>
  Boolean(client && client.status === 'ready');

export const pingRedis = async (client = redisClient) => {
  if (!client || client.status === 'end') return false;
  try {
    const res = await client.ping();
    return res === 'PONG';
  } catch {
    return false;
  }
};

export const disconnectRedis = async () => {
  if (redisClient && redisClient.status !== 'end') {
    await redisClient.quit().catch(() => {});
  }
};
