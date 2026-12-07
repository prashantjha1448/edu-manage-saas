import Redis from 'ioredis';

let redisClient = null;

export const connectRedis = async () => {
  const url = process.env.REDIS_URL;
  if (!url) {
    console.warn('REDIS_URL not set — Redis caching disabled (using direct DB queries).');
    return null;
  }

  redisClient = new Redis(url, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: true,
  });

  redisClient.on('error', (err) => {
    console.warn('[Redis] connection error:', err.message);
  });

  try {
    await redisClient.connect();
    await redisClient.ping();
    console.log('[Redis] connected successfully');
  } catch (err) {
    console.warn(`[Redis] connection failed (falling back to DB): ${err.message}`);
  }

  return redisClient;
};

export const getRedisClient = () => redisClient;

export const isRedisReady = (client = redisClient) =>
  Boolean(client && client.status === 'ready');

export const disconnectRedis = async () => {
  if (redisClient && redisClient.status !== 'end') {
    await redisClient.quit().catch(() => {});
  }
};
