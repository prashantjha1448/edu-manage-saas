import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { cacheAside, cacheKeys, invalidateCache } from '../src/utils/cache.js';
import { addClass, listClasses } from '../src/modules/schools/schools.service.js';

const createMockRedis = ({ initial = {}, failRead = false, failWrite = false } = {}) => {
  const store = new Map(Object.entries(initial));
  return {
    status: 'ready',
    store,
    async get(key) {
      if (failRead) throw new Error('Redis timeout');
      return store.has(key) ? store.get(key) : null;
    },
    async set(key, val, mode, ttl) {
      if (failWrite) throw new Error('Redis read-only');
      store.set(key, val);
      this.lastSet = { key, mode, ttl };
    },
    async del(...keys) {
      for (const k of keys) store.delete(k);
    },
  };
};

describe('Redis Cache-Aside & Graceful Degradation', () => {
  it('returns cached JSON on cache hit without invoking DB fetcher', async () => {
    const redis = createMockRedis({
      initial: { 'school:1:classes': JSON.stringify([{ id: 5, name: 'Class 5' }]) },
    });
    let fetcherCalled = false;

    const data = await cacheAside(
      {
        key: cacheKeys.schoolClasses(1),
        ttlSeconds: 300,
        fetcher: async () => {
          fetcherCalled = true;
          return [];
        },
      },
      redis
    );

    assert.equal(fetcherCalled, false);
    assert.deepEqual(data, [{ id: 5, name: 'Class 5' }]);
  });

  it('calls fetcher on cache miss, writes to Redis with EX TTL, and deletes on invalidateCache', async () => {
    const redis = createMockRedis();
    const key = cacheKeys.schoolClasses(2);

    const data = await cacheAside(
      {
        key,
        ttlSeconds: 180,
        fetcher: async () => [{ id: 1, name: 'Nursery' }],
      },
      redis
    );

    assert.deepEqual(data, [{ id: 1, name: 'Nursery' }]);
    assert.equal(redis.lastSet.mode, 'EX');
    assert.equal(redis.lastSet.ttl, 180);
    assert.ok(redis.store.has(key));

    await invalidateCache(key, redis);
    assert.equal(redis.store.has(key), false);
  });

  it('falls back to DB fetcher when Redis errors on read or write', async () => {
    const brokenRedis = createMockRedis({ failRead: true, failWrite: true });

    const data = await cacheAside(
      {
        key: 'school:9:subjects',
        fetcher: async () => [{ id: 1, name: 'Science' }],
      },
      brokenRedis
    );

    assert.deepEqual(data, [{ id: 1, name: 'Science' }]);
  });

  it('invalidates cached classes when addClass is called', async () => {
    const redis = createMockRedis({
      initial: { 'school:1:classes': JSON.stringify([{ id: 1, name: 'Old' }]) },
    });

    const listed = await listClasses(1, {
      cacheAside: (opts) => cacheAside(opts, redis),
      findClassesBySchool: async () => [{ id: 1, name: 'Fresh' }],
    });
    assert.equal(listed[0].name, 'Old');

    await addClass(
      { schoolId: 1, name: 'Class 6', displayOrder: 6, allowStudentLogin: true },
      {
        createClass: async (args) => ({ id: 2, ...args }),
        invalidateCache: (k) => invalidateCache(k, redis),
      }
    );

    assert.equal(redis.store.has('school:1:classes'), false);
  });
});
