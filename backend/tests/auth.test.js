import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import {
  detectIdentifierType,
  normalizeEmail,
  normalizePhone,
} from '../src/utils/identifier.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../src/utils/jwt.js';

describe('Identifier normalization & detection', () => {
  it('normalizes email to lowercase trimmed', () => {
    assert.equal(normalizeEmail('  Ram.Kumar@Gmail.COM '), 'ram.kumar@gmail.com');
  });

  it('normalizes 10-digit Indian phone and E.164 phone', () => {
    assert.equal(normalizePhone('98765-43210'), '+919876543210');
    assert.equal(normalizePhone('919876543210'), '+919876543210');
    assert.equal(normalizePhone('+1 (415) 555-2671'), '+14155552671');
    assert.throws(() => normalizePhone('12345'), { statusCode: 400 });
  });

  it('detects email, phone, and numeric/alphanumeric codes without breaking numeric Scholar IDs', () => {
    assert.deepEqual(detectIdentifierType('User@School.in'), {
      type: 'email',
      value: 'user@school.in',
    });
    assert.deepEqual(detectIdentifierType('98765 43210'), {
      type: 'phone',
      value: '+919876543210',
    });
    assert.deepEqual(detectIdentifierType('chh-emp-01'), {
      type: 'code',
      value: 'CHH-EMP-01',
    });
    assert.deepEqual(detectIdentifierType('202601'), {
      type: 'code',
      value: '202601',
    });
  });
});

describe('JWT helpers', () => {
  it('signs and verifies access & refresh tokens with separate secrets', () => {
    const access = signAccessToken({ userId: 42 });
    const refresh = signRefreshToken({ userId: 42 });

    assert.equal(verifyAccessToken(access).userId, 42);
    assert.equal(verifyRefreshToken(refresh).userId, 42);

    assert.throws(() => verifyAccessToken(refresh), { statusCode: 401 });
    assert.throws(() => verifyRefreshToken(access), { statusCode: 401 });
    assert.throws(() => verifyAccessToken(`${access}tampered`), { statusCode: 401 });
  });
});

describe('HTTP Auth & Error Pipeline', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/v1/health returns 200', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
  });

  it('GET /api/v1/unknown returns 404 from notFound handler', async () => {
    const res = await fetch(`${baseUrl}/api/v1/unknown`);
    const body = await res.json();
    assert.equal(res.status, 404);
    assert.equal(body.success, false);
  });

  it('POST /api/v1/auth/login validates body with Zod and returns 400', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.message, 'Validation failed');
    assert.ok(Array.isArray(body.errors) && body.errors.length >= 2);
  });

  it('GET /api/v1/auth/me rejects missing Bearer token with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/me`);
    const body = await res.json();
    assert.equal(res.status, 401);
    assert.equal(body.success, false);
  });

  it('POST /api/v1/auth/refresh rejects missing cookie with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/refresh`, { method: 'POST' });
    const body = await res.json();
    assert.equal(res.status, 401);
    assert.equal(body.message, 'Refresh token missing');
  });
});
