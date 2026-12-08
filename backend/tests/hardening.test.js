import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { validateEnv } from '../src/config/env.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { sanitizeInputs, sanitizeValueInPlace } from '../src/middlewares/sanitize.middleware.js';
import { saveLocalPublicMediaBuffer } from '../src/utils/cloudinary.js';
import { createHybridRateLimitStore } from '../src/utils/rateLimiter.js';

const FULL_PROD_ENV = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://localhost/test',
  MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/school_management',
  REDIS_URL: 'rediss://default:pass@redis.example.com:6379',
  JWT_ACCESS_SECRET: 'access-secret-distinct',
  JWT_REFRESH_SECRET: 'refresh-secret-distinct',
  PLATFORM_JWT_SECRET: 'platform-access-distinct',
  PLATFORM_JWT_REFRESH_SECRET: 'platform-refresh-distinct',
  CLIENT_URL: 'https://sms.example.com',
  CLOUDINARY_CLOUD_NAME: 'schoolhub',
  CLOUDINARY_API_KEY: '123456',
  CLOUDINARY_API_SECRET: 'cloud-secret',
  RESEND_API_KEY: 're_test_123',
  EMAIL_FROM: 'noreply@schoolhub.example',
};

describe('Phase 6: Environment, Rate Limiter & Error Hardening', () => {
  it('validateEnv throws when required variables are missing and validates full production env', () => {
    assert.throws(() => validateEnv({}), /NEON_DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET/);
    assert.throws(
      () =>
        validateEnv({
          ...FULL_PROD_ENV,
          CLIENT_URL: '',
        }),
      /CLIENT_URL/
    );
    assert.throws(
      () =>
        validateEnv({
          ...FULL_PROD_ENV,
          MONGODB_URI: '',
          REDIS_URL: '',
        }),
      /MONGODB_URI, REDIS_URL/
    );
    assert.throws(
      () =>
        validateEnv({
          ...FULL_PROD_ENV,
          RESEND_API_KEY: '',
        }),
      /RESEND_API_KEY/
    );
    assert.doesNotThrow(() => validateEnv(FULL_PROD_ENV));
    assert.throws(
      () =>
        validateEnv({
          ...FULL_PROD_ENV,
          ALLOW_DEV_PLATFORM_2FA_BYPASS: 'true',
        }),
      /ALLOW_DEV_PLATFORM_2FA_BYPASS cannot be enabled in production/
    );
  });

  it('configures trust proxy for reverse proxy / AWS ALB deployments', () => {
    assert.equal(app.get('trust proxy'), 1);
  });

  it('maps Mongoose CastError to 400 Bad Request in errorHandler', () => {
    let statusCode = null;
    let body = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
      },
    };

    const castErr = new Error('Cast to ObjectId failed');
    castErr.name = 'CastError';
    castErr.path = '_id';

    errorHandler(castErr, {}, res, () => {});
    assert.equal(statusCode, 400);
    assert.equal(body.success, false);
    assert.match(body.message, /Invalid _id identifier/);

    const dnsErr = new Error('getaddrinfo ENOTFOUND ep-example.neon.tech');
    dnsErr.code = 'ENOTFOUND';
    errorHandler(dnsErr, {}, res, () => {});
    assert.equal(statusCode, 503);
    assert.equal(body.success, false);
    assert.doesNotMatch(body.message, /ep-example\.neon\.tech/);
  });

  it('hybrid rate limit store uses Redis when ready and falls back to memory when disconnected', async () => {
    let expiredMs = null;
    const mockRedis = {
      status: 'ready',
      multi() {
        return {
          incr() {
            return this;
          },
          pttl() {
            return this;
          },
          async exec() {
            return [
              [null, 3],
              [null, -1],
            ];
          },
        };
      },
      async pexpire(_key, ms) {
        expiredMs = ms;
      },
    };

    const redisStore = createHybridRateLimitStore({
      prefix: 'rl:test',
      getClient: () => mockRedis,
    });
    redisStore.init({ windowMs: 60_000 });

    const hit = await redisStore.increment('1.2.3.4');
    assert.equal(hit.totalHits, 3);
    assert.equal(expiredMs, 60_000);

    const memoryFallbackStore = createHybridRateLimitStore({
      prefix: 'rl:fallback',
      getClient: () => null,
    });
    memoryFallbackStore.init({ windowMs: 60_000 });
    const memHit1 = await memoryFallbackStore.increment('1.2.3.4');
    const memHit2 = await memoryFallbackStore.increment('1.2.3.4');
    assert.equal(memHit1.totalHits, 1);
    assert.equal(memHit2.totalHits, 2);
  });
});

describe('Phase 6 HTTP Hardening Headers & Probe Exemption', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('sets security headers (Helmet) and exempts /health and /webhooks from /api/v1 rate limiter', async () => {
    // Trigger 305 requests against /api/v1/unknown to saturate the 300-req apiLimiter
    const batches = [];
    for (let i = 0; i < 305; i++) {
      batches.push(fetch(`${baseUrl}/api/v1/unknown`));
    }
    const results = await Promise.all(batches);
    assert.ok(results.some((r) => r.status === 429));

    // Health probe and webhook endpoint must remain exempt from 429
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    assert.ok(healthRes.headers.get('x-content-type-options'));

    const webhookRes = await fetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'payment.captured' }),
    });
    assert.equal(webhookRes.status, 401);

    const rootHealthRes = await fetch(`${baseUrl}/health`);
    assert.ok([200, 503].includes(rootHealthRes.status));
    const rootHealthBody = await rootHealthRes.json();
    assert.ok(rootHealthBody.services);
    assert.ok(['up', 'down'].includes(rootHealthBody.services.postgres));
    assert.ok(['up', 'down', 'not_configured'].includes(rootHealthBody.services.mongodb));
    assert.ok(['up', 'down', 'not_configured'].includes(rootHealthBody.services.redis));
  });

  it('sanitizes $, dotted, and prototype pollution keys without mutating Express 5 req.query getter', async () => {
    const dirty = {
      email: 'user@school.in',
      $gt: '',
      'nested.dotted': 'bad',
      nested: { $ne: null, ok: 'keep', 'a.b': 1 },
      arr: [{ $where: '1==1', valid: true }],
    };
    Object.defineProperty(dirty, '__proto__', {
      value: { polluted: true },
      enumerable: true,
      configurable: true,
    });
    sanitizeValueInPlace(dirty);
    assert.equal(dirty.email, 'user@school.in');
    assert.equal('$gt' in dirty, false);
    assert.equal('nested.dotted' in dirty, false);
    assert.equal(Object.hasOwn(dirty, '__proto__'), false);
    assert.deepEqual(dirty.nested, { ok: 'keep' });
    assert.deepEqual(dirty.arr, [{ valid: true }]);

    // Verify middleware works with Express 5 read-only query getter
    const fakeReq = { body: { $or: [1], safe: 'yes' }, params: { id: '12' } };
    Object.defineProperty(fakeReq, 'query', {
      get() {
        return this._q || (this._q = { search: 'ram', $regex: '.*' });
      },
    });
    let nextCalled = false;
    sanitizeInputs(fakeReq, {}, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.deepEqual(fakeReq.body, { safe: 'yes' });
    assert.deepEqual(fakeReq.query, { search: 'ram' });

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await assert.rejects(
        () =>
          saveLocalPublicMediaBuffer({
            schoolId: 1,
            folder: 'students',
            mimeType: 'image/png',
            buffer: Buffer.from('png'),
          }),
        /Local disk storage is disabled in production/
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
