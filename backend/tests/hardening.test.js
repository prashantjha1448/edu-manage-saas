import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { validateEnv } from '../src/config/env.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { createHybridRateLimitStore } from '../src/utils/rateLimiter.js';

describe('Phase 6: Environment, Rate Limiter & Error Hardening', () => {
  it('validateEnv throws when required variables are missing and requires CLIENT_URL in production', () => {
    assert.throws(() => validateEnv({}), /NEON_DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET/);
    assert.throws(
      () =>
        validateEnv({
          NODE_ENV: 'production',
          NEON_DATABASE_URL: 'postgres://localhost/test',
          JWT_ACCESS_SECRET: 'access',
          JWT_REFRESH_SECRET: 'refresh',
        }),
      /CLIENT_URL/
    );
    assert.doesNotThrow(() =>
      validateEnv({
        NODE_ENV: 'production',
        NEON_DATABASE_URL: 'postgres://localhost/test',
        JWT_ACCESS_SECRET: 'access',
        JWT_REFRESH_SECRET: 'refresh',
        CLIENT_URL: 'https://sms.example.com',
      })
    );
    assert.throws(
      () =>
        validateEnv({
          NODE_ENV: 'production',
          NEON_DATABASE_URL: 'postgres://localhost/test',
          JWT_ACCESS_SECRET: 'access',
          JWT_REFRESH_SECRET: 'refresh',
          CLIENT_URL: 'https://sms.example.com',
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
  });
});
