import { getRedisClient, isRedisReady } from '../config/redis.js';

export const cacheKeys = {
  schoolClasses: (schoolId) => `school:${schoolId}:classes`,
  schoolSubjects: (schoolId) => `school:${schoolId}:subjects`,
  schoolAcademicYears: (schoolId) => `school:${schoolId}:academic-years`,
  sectionTimetable: (schoolId, academicYearId, sectionId) =>
    `school:${schoolId}:timetable:${academicYearId}:${sectionId}`,
  schoolBusRoutes: (schoolId) => `school:${schoolId}:bus-routes`,
  schoolLicense: (schoolId) => `school:${schoolId}:license`,
};

export const cacheAside = async (
  { key, ttlSeconds = 300, fetcher },
  redisClient = getRedisClient()
) => {
  if (!redisClient || !isRedisReady(redisClient)) {
    return fetcher();
  }

  try {
    const cached = await redisClient.get(key);
    if (cached !== null) {
      return JSON.parse(cached);
    }
  } catch (err) {
    console.warn(`[Redis] cache read failed for ${key}:`, err.message);
    return fetcher();
  }

  const freshData = await fetcher();

  try {
    await redisClient.set(key, JSON.stringify(freshData), 'EX', ttlSeconds);
  } catch (err) {
    console.warn(`[Redis] cache write failed for ${key}:`, err.message);
  }

  return freshData;
};

export const invalidateCache = async (keys, redisClient = getRedisClient()) => {
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (list.length === 0 || !redisClient || !isRedisReady(redisClient)) {
    return;
  }

  try {
    await redisClient.del(...list);
  } catch (err) {
    console.warn('[Redis] cache invalidation failed:', err.message);
  }
};
