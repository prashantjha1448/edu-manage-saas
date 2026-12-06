import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import express from 'express';
import { z } from 'zod';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app, { getAllowedOrigins } from '../src/app.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { getDemoAccounts, runSeed } from '../src/scripts/seed.js';
import { loginWithPassword } from '../src/modules/auth/auth.service.js';
import { maskSecrets, sanitizeLogMessage } from '../src/utils/logger.js';
import { createLoginLockout } from '../src/utils/loginLockout.js';
import { buildPaginationMeta, parsePagination } from '../src/utils/pagination.js';
import { validateRequest } from '../src/utils/validate.js';

describe('Stage 1 Common Layer, Security & Stage 0 Seed Guard', () => {
  let appServer;
  let appBaseUrl;
  let valServer;
  let valBaseUrl;

  before(async () => {
    await new Promise((resolve) => {
      appServer = app.listen(0, () => {
        appBaseUrl = `http://127.0.0.1:${appServer.address().port}`;
        resolve();
      });
    });

    const vApp = express();
    vApp.use(express.json());
    vApp.post(
      '/test-validate/:id',
      validateRequest({
        params: z.object({ id: z.coerce.number().int().positive() }),
        body: z.object({ title: z.string().trim().min(3, 'Title must be at least 3 chars') }),
      }),
      (req, res) => {
        res.json({ success: true, validated: req.validated });
      }
    );
    vApp.use(errorHandler);

    await new Promise((resolve) => {
      valServer = vApp.listen(0, () => {
        valBaseUrl = `http://127.0.0.1:${valServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => appServer.close(resolve));
    await new Promise((resolve) => valServer.close(resolve));
  });

  it('seed helper lists all 7 required roles and refuses NODE_ENV=production', async () => {
    const accounts = getDemoAccounts();
    const roleSet = new Set(accounts.flatMap((a) => a.roles));
    for (const r of ['admin', 'teacher', 'student', 'parent', 'guard', 'driver']) {
      assert.ok(roleSet.has(r), `Missing role ${r}`);
    }
    const dual = accounts.find((a) => a.key === 'teacher_parent');
    assert.deepEqual(dual.roles, ['teacher', 'parent']);

    await assert.rejects(
      () => runSeed({ env: { NODE_ENV: 'production' } }),
      /Refusing to run demo seed script in production/
    );
  });

  it('caps pagination limit at 50 and rejects invalid page/limit with 400', () => {
    const capped = parsePagination({ page: '2', limit: '500' });
    assert.deepEqual(capped, { page: 2, limit: 50, offset: 50 });

    const meta = buildPaginationMeta({ page: 2, limit: 50, total: 120 });
    assert.deepEqual(meta, {
      page: 2,
      limit: 50,
      total: 120,
      totalPages: 3,
      hasNext: true,
      hasPrev: true,
    });

    assert.throws(() => parsePagination({ page: '0' }), { statusCode: 400 });
    assert.throws(() => parsePagination({ limit: '-5' }), { statusCode: 400 });
  });

  it('masks passwords, JWTs, Bearer headers, and DB URLs in logs', () => {
    const masked = maskSecrets({
      email: 'a@b.com',
      password: 'SuperSecretPassword',
      nested: { accessToken: 'eyJ.abc.xyz', authorization: 'Bearer tok123' },
    });
    assert.equal(masked.email, 'a@b.com');
    assert.equal(masked.password, '[REDACTED]');
    assert.equal(masked.nested.accessToken, '[REDACTED]');
    assert.equal(masked.nested.authorization, '[REDACTED]');

    const clean = sanitizeLogMessage(
      'Failed connecting postgresql://user:pass@host/db with Bearer secret.jwt.token'
    );
    assert.doesNotMatch(clean, /pass@host/);
    assert.doesNotMatch(clean, /secret\.jwt\.token/);
  });

  it('validateRequest returns clean Zod field errors (400) and errorHandler maps malformed JSON & 23514', async () => {
    const badRes = await fetch(`${valBaseUrl}/test-validate/0`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'hi' }),
    });
    const badBody = await badRes.json();
    assert.equal(badRes.status, 400);
    assert.equal(badBody.message, 'Validation failed');
    assert.ok(badBody.errors.some((e) => e.field === 'id'));

    const malformedRes = await fetch(`${valBaseUrl}/test-validate/1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"title": ',
    });
    const malformedBody = await malformedRes.json();
    assert.equal(malformedRes.status, 400);
    assert.equal(malformedBody.message, 'Malformed JSON payload');

    let statusCode = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json() {},
    };
    const pgCheckErr = Object.assign(new Error('violates check constraint'), { code: '23514' });
    errorHandler(pgCheckErr, {}, res, () => {});
    assert.equal(statusCode, 400);
  });

  it('locks login after 6 failed password attempts (even if 7th uses correct password) and resets on valid login', async () => {
    const hash = await bcrypt.hash('RightPass@123', 4);
    const lockout = createLoginLockout({ maxFailedAttempts: 6, getClient: () => null });
    const deps = {
      loginLockout: lockout,
      findUserByEmail: async (email) =>
        email === 'locktest@school.in'
          ? {
              id: 1,
              name: 'Lock Test',
              email: 'locktest@school.in',
              phone: '+919800000999',
              password_hash: hash,
              is_active: true,
            }
          : null,
      findUserByPhone: async () => null,
      findUsersByCode: async () => [],
      findUserSchoolRoles: async () => [],
      saveRefreshToken: async () => {},
    };

    for (let i = 0; i < 6; i++) {
      await assert.rejects(
        () =>
          loginWithPassword(
            { identifier: 'locktest@school.in', password: 'WrongPassword!' },
            deps
          ),
        { statusCode: 401 }
      );
    }

    // 7th attempt must be blocked with 429 even with the right password
    await assert.rejects(
      () =>
        loginWithPassword(
          { identifier: 'locktest@school.in', password: 'RightPass@123' },
          deps
        ),
      { statusCode: 429 }
    );

    // Different identifier can succeed and reset cleanly
    const lockout2 = createLoginLockout({ maxFailedAttempts: 6, getClient: () => null });
    const deps2 = { ...deps, loginLockout: lockout2 };
    await assert.rejects(
      () => loginWithPassword({ identifier: 'locktest@school.in', password: 'Wrong' }, deps2),
      { statusCode: 401 }
    );
    const ok = await loginWithPassword(
      { identifier: 'locktest@school.in', password: 'RightPass@123' },
      deps2
    );
    assert.ok(ok.accessToken);
  });

  it('enforces strict CORS allowlist and serves OpenAPI docs on /api/v1/docs & /docs.json', async () => {
    const origins = getAllowedOrigins({
      NODE_ENV: 'production',
      CLIENT_URL: 'https://admin.chh.edu.in, https://portal.chh.edu.in',
    });
    assert.equal(origins.has('https://admin.chh.edu.in'), true);
    assert.equal(origins.has('https://evil.com'), false);

    const blockedCors = await fetch(`${appBaseUrl}/api/v1/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(blockedCors.status, 403);

    const allowedCors = await fetch(`${appBaseUrl}/api/v1/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowedCors.status, 200);
    assert.equal(allowedCors.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const superadminCors = await fetch(`${appBaseUrl}/api/v1/health`, {
      headers: { Origin: 'http://localhost:5174' },
    });
    assert.equal(superadminCors.status, 200);
    assert.equal(superadminCors.headers.get('access-control-allow-origin'), 'http://localhost:5174');

    const docsJsonRes = await fetch(`${appBaseUrl}/api/v1/docs.json`);
    const spec = await docsJsonRes.json();
    assert.equal(docsJsonRes.status, 200);
    assert.equal(spec.openapi, '3.0.3');
    assert.ok(spec.paths['/auth/mobile/login']);

    const docsHtmlRes = await fetch(`${appBaseUrl}/api/v1/docs`);
    const html = await docsHtmlRes.text();
    assert.equal(docsHtmlRes.status, 200);
    assert.match(html, /CHH School Management System API/);
  });
});
