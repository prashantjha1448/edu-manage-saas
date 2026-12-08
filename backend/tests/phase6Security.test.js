import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcrypt';
import express from 'express';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';
process.env.PLATFORM_JWT_SECRET =
  process.env.PLATFORM_JWT_SECRET || 'test-platform-secret-key-1234567890';
process.env.PLATFORM_JWT_REFRESH_SECRET =
  process.env.PLATFORM_JWT_REFRESH_SECRET || 'test-platform-refresh-secret-098765';

import { validateEnv } from '../src/config/env.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { createAuthenticate, createRequireSchoolRole } from '../src/middlewares/auth.middleware.js';
import {
  createAuthenticatePlatformAdmin,
  requirePlatformPermission,
} from '../src/middlewares/platformAuth.middleware.js';
import { verifySchoolAdminWeb2fa } from '../src/modules/auth/auth.service.js';
import {
  addTicketMessageForSchool,
  listTicketMessagesForSchool,
  loginPlatformAdminWithPassword,
  resolvePrivateDocumentDownload,
  verifyPlatformAdmin2fa,
} from '../src/modules/platform/platform.service.js';
import {
  assertAllowedPrivateDocument,
  resolveLocalPrivateDocumentPath,
} from '../src/utils/cloudinary.js';
import {
  signAccessToken,
  signPlatformAccessToken,
  signPlatformMfaToken,
  signSchoolAdminMfaToken,
} from '../src/utils/jwt.js';
import { generateTotpSecret } from '../src/utils/totp.js';

describe('Phase 6 Security Hardening, IDOR Isolation, RBAC & Migration Guards', () => {
  let rbacServer;
  let rbacBaseUrl;
  let tenantServer;
  let tenantBaseUrl;

  const staffMap = new Map([
    [1, { id: 1, name: 'Owner', email: 'owner@p.in', role: 'owner', is_active: true }],
    [2, { id: 2, name: 'Support', email: 'sup@p.in', role: 'support_manager', is_active: true }],
    [3, { id: 3, name: 'Billing', email: 'bill@p.in', role: 'billing_manager', is_active: true }],
    [4, { id: 4, name: 'Verify', email: 'ver@p.in', role: 'verification_manager', is_active: true }],
    [5, { id: 5, name: 'Tech', email: 'tech@p.in', role: 'technical_admin', is_active: true }],
  ]);

  before(async () => {
    const rbacApp = express();
    rbacApp.use(express.json());
    const authPlatform = createAuthenticatePlatformAdmin({
      findPlatformAdminById: async (id) => staffMap.get(id) || null,
    });
    rbacApp.post('/rbac/support', authPlatform, requirePlatformPermission('support:write'), (_req, res) =>
      res.status(200).json({ ok: true })
    );
    rbacApp.post('/rbac/billing', authPlatform, requirePlatformPermission('billing:write'), (_req, res) =>
      res.status(200).json({ ok: true })
    );
    rbacApp.post('/rbac/verify', authPlatform, requirePlatformPermission('verification:write'), (_req, res) =>
      res.status(200).json({ ok: true })
    );
    rbacApp.post('/rbac/modules', authPlatform, requirePlatformPermission('modules:write'), (_req, res) =>
      res.status(200).json({ ok: true })
    );
    rbacApp.post('/rbac/staff', authPlatform, requirePlatformPermission('staff:write'), (_req, res) =>
      res.status(200).json({ ok: true })
    );
    rbacApp.use(errorHandler);
    await new Promise((resolve) => {
      rbacServer = rbacApp.listen(0, () => {
        rbacBaseUrl = `http://127.0.0.1:${rbacServer.address().port}`;
        resolve();
      });
    });

    const tenantApp = express();
    tenantApp.use(express.json());
    const authSchool = createAuthenticate({
      findUserById: async (id) => ({ id, name: 'School User', is_active: true }),
    });
    const requireSchoolAdmin = createRequireSchoolRole({
      findUserRolesInSchool: async (userId, schoolId) => {
        // User 10 is admin ONLY in School 1, teacher ONLY in School 2
        if (userId === 10 && schoolId === 1) return ['admin'];
        if (userId === 10 && schoolId === 2) return ['teacher'];
        return [];
      },
    });
    tenantApp.get(
      '/schools/:schoolId/admin/dashboard',
      authSchool,
      requireSchoolAdmin('admin'),
      (req, res) => res.status(200).json({ ok: true, schoolId: req.schoolId })
    );
    tenantApp.use(errorHandler);
    await new Promise((resolve) => {
      tenantServer = tenantApp.listen(0, () => {
        tenantBaseUrl = `http://127.0.0.1:${tenantServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => rbacServer.close(resolve));
    await new Promise((resolve) => tenantServer.close(resolve));
  });

  it('blocks dev 2FA bypass and shared JWT secrets in production env validation & login', async () => {
    assert.throws(
      () =>
        validateEnv({
          NODE_ENV: 'production',
          NEON_DATABASE_URL: 'postgres://db',
          CLIENT_URL: 'https://app.schoolhub.in',
          JWT_ACCESS_SECRET: 'school-access',
          JWT_REFRESH_SECRET: 'school-refresh',
          PLATFORM_JWT_SECRET: 'platform-access',
          PLATFORM_JWT_REFRESH_SECRET: 'platform-refresh',
          ALLOW_DEV_PLATFORM_2FA_BYPASS: 'true',
        }),
      /ALLOW_DEV_PLATFORM_2FA_BYPASS cannot be enabled in production/
    );

    assert.throws(
      () =>
        validateEnv({
          NODE_ENV: 'production',
          NEON_DATABASE_URL: 'postgres://db',
          CLIENT_URL: 'https://app.schoolhub.in',
          JWT_ACCESS_SECRET: 'same-secret',
          JWT_REFRESH_SECRET: 'school-refresh',
          PLATFORM_JWT_SECRET: 'same-secret',
          PLATFORM_JWT_REFRESH_SECRET: 'platform-refresh',
        }),
      /must be distinct from school JWT secrets/
    );

    assert.doesNotThrow(() =>
      validateEnv({
        NODE_ENV: 'production',
        NEON_DATABASE_URL: 'postgres://db',
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/school_management',
        REDIS_URL: 'rediss://default:pass@redis.example.com:6379',
        CLIENT_URL: 'https://app.schoolhub.in',
        JWT_ACCESS_SECRET: 'school-access',
        JWT_REFRESH_SECRET: 'school-refresh',
        PLATFORM_JWT_SECRET: 'platform-access',
        PLATFORM_JWT_REFRESH_SECRET: 'platform-refresh',
        CLOUDINARY_CLOUD_NAME: 'schoolhub',
        CLOUDINARY_API_KEY: '123456',
        CLOUDINARY_API_SECRET: 'cloud-secret',
        RESEND_API_KEY: 're_test_123',
        EMAIL_FROM: 'noreply@schoolhub.example',
      })
    );

    // Runtime production login check ignores ALLOW_DEV_PLATFORM_2FA_BYPASS='true'
    const prevEnv = process.env.NODE_ENV;
    const prevBypass = process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS;
    process.env.NODE_ENV = 'production';
    process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS = 'true';
    try {
      const hash = await bcrypt.hash('OwnerPass@2026', 4);
      const res = await loginPlatformAdminWithPassword(
        { email: 'owner@schoolhub.example', password: 'OwnerPass@2026' },
        {
          findPlatformAdminByEmail: async () => ({
            id: 1,
            name: 'Owner',
            email: 'owner@schoolhub.example',
            password_hash: hash,
            totp_secret: generateTotpSecret(),
            totp_enabled: true,
            is_active: true,
          }),
          updatePlatformAdminLastLogin: async () => {},
        }
      );
      assert.equal(res.requires2fa, true);
      assert.equal(res.devBypass, undefined);
      assert.equal(res.accessToken, undefined);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevBypass === undefined) delete process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS;
      else process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS = prevBypass;
    }
  });

  it('enforces multi-tenant IDOR isolation across schools, ticket threads & mobile admin guard', async () => {
    const webToken = signAccessToken({ userId: 10, clientType: 'web' });
    const mobileToken = signAccessToken({ userId: 10, clientType: 'mobile' });

    // School 1 allowed -> 200; School 2 (teacher only) -> 403; School 99 (no role) -> 403
    const s1 = await fetch(`${tenantBaseUrl}/schools/1/admin/dashboard`, {
      headers: { Authorization: `Bearer ${webToken}` },
    });
    assert.equal(s1.status, 200);

    const s2 = await fetch(`${tenantBaseUrl}/schools/2/admin/dashboard`, {
      headers: { Authorization: `Bearer ${webToken}` },
    });
    assert.equal(s2.status, 403);

    const s99 = await fetch(`${tenantBaseUrl}/schools/99/admin/dashboard`, {
      headers: { Authorization: `Bearer ${webToken}` },
    });
    assert.equal(s99.status, 403);

    // Mobile token cannot hit school admin routes even for School 1
    const mob = await fetch(`${tenantBaseUrl}/schools/1/admin/dashboard`, {
      headers: { Authorization: `Bearer ${mobileToken}` },
    });
    assert.equal(mob.status, 403);

    // Cross-school support ticket thread IDOR guard
    await assert.rejects(
      () =>
        listTicketMessagesForSchool(
          { ticketId: 55, schoolId: 2 },
          {
            listSupportTicketMessages: async () => ({
              ticket: { id: 55, school_id: 1 },
              messages: [],
            }),
          }
        ),
      { statusCode: 403 }
    );

    await assert.rejects(
      () =>
        addTicketMessageForSchool(
          {
            ticketId: 55,
            schoolId: 2,
            senderUserId: 10,
            senderName: 'Attacker',
            message: 'Trying to access School 1 ticket',
          },
          {
            addSupportTicketMessageTx: async ({ schoolId }) => {
              assert.equal(schoolId, 2);
              const err = new Error('Ticket does not belong to this school');
              err.statusCode = 403;
              throw err;
            },
          }
        ),
      { statusCode: 403 }
    );
  });

  it('enforces HTTP-level RBAC matrix across all 5 non-owner platform staff roles', async () => {
    const tok = (id) => signPlatformAccessToken({ platformAdminId: id, mfaVerified: true });

    const cases = [
      { id: 1, path: '/rbac/staff', status: 200 },
      { id: 2, path: '/rbac/support', status: 200 },
      { id: 2, path: '/rbac/billing', status: 403 },
      { id: 2, path: '/rbac/staff', status: 403 },
      { id: 3, path: '/rbac/billing', status: 200 },
      { id: 3, path: '/rbac/support', status: 403 },
      { id: 4, path: '/rbac/verify', status: 200 },
      { id: 4, path: '/rbac/billing', status: 403 },
      { id: 5, path: '/rbac/modules', status: 200 },
      { id: 5, path: '/rbac/verify', status: 403 },
    ];

    for (const c of cases) {
      const res = await fetch(`${rbacBaseUrl}${c.path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok(c.id)}` },
      });
      assert.equal(
        res.status,
        c.status,
        `Expected ${c.status} for admin ${c.id} on ${c.path}, got ${res.status}`
      );
    }
  });

  it('locks down repeated invalid TOTP guesses on both platform & school admin 2FA verification', async () => {
    const secret = generateTotpSecret();
    const pMfa = signPlatformMfaToken({ platformAdminId: 801 });
    for (let i = 0; i < 6; i += 1) {
      await assert.rejects(
        () =>
          verifyPlatformAdmin2fa(
            { mfaToken: pMfa, totpCode: '000000' },
            {
              findPlatformAdminById: async () => ({
                id: 801,
                is_active: true,
                totp_secret: secret,
              }),
            }
          ),
        { statusCode: 401 }
      );
    }
    await assert.rejects(
      () =>
        verifyPlatformAdmin2fa(
          { mfaToken: pMfa, totpCode: '000000' },
          {
            findPlatformAdminById: async () => ({
              id: 801,
              is_active: true,
              totp_secret: secret,
            }),
          }
        ),
      { statusCode: 429 }
    );

    const sMfa = signSchoolAdminMfaToken({ userId: 802, setupRequired: false });
    for (let i = 0; i < 6; i += 1) {
      await assert.rejects(
        () =>
          verifySchoolAdminWeb2fa(
            { mfaToken: sMfa, totpCode: '000000' },
            {
              findUserById: async () => ({
                id: 802,
                is_active: true,
                totp_secret: secret,
              }),
            }
          ),
        { statusCode: 401 }
      );
    }
    await assert.rejects(
      () =>
        verifySchoolAdminWeb2fa(
          { mfaToken: sMfa, totpCode: '000000' },
          {
            findUserById: async () => ({
              id: 802,
              is_active: true,
              totp_secret: secret,
            }),
          }
        ),
      { statusCode: 429 }
    );
  });

  it('rejects private document path traversal, expired signatures, and prohibited personal IDs', async () => {
    assert.throws(() => resolveLocalPrivateDocumentPath('../.env'), { statusCode: 403 });
    assert.throws(() => resolveLocalPrivateDocumentPath('/etc/passwd'), { statusCode: 403 });
    assert.throws(
      () =>
        assertAllowedPrivateDocument({
          documentType: 'registration_cert',
          originalFilename: 'principal_aadhar_front.png',
        }),
      { statusCode: 400 }
    );

    await assert.rejects(
      () =>
        resolvePrivateDocumentDownload(
          { documentId: 9, exp: '1700000000', sig: '0'.repeat(64) },
          {
            findPrivateDocumentWithKeyById: async () => ({
              id: 9,
              storage_provider: 'local_private',
              storage_key: 'application-1/registration_cert.pdf',
            }),
          }
        ),
      { statusCode: 401 }
    );
  });

  it('verifies monotonic SQL migration sequence 001..037 without gaps or duplicates', () => {
    const sqlDir = path.resolve(process.cwd(), 'src', 'sql');
    const files = fs.readdirSync(sqlDir).filter((f) => f.endsWith('.sql')).sort();
    const prefixes = files.map((f) => Number(f.slice(0, 3)));
    assert.equal(prefixes[0], 1);
    assert.ok(prefixes[prefixes.length - 1] >= 37);
    for (let i = 0; i < prefixes.length; i += 1) {
      assert.equal(prefixes[i], i + 1, `Expected migration ${i + 1}, got ${files[i]}`);
    }
    for (const file of files.slice(31)) {
      const content = fs.readFileSync(path.join(sqlDir, file), 'utf8');
      assert.match(content, /IF (NOT )?EXISTS/i, `${file} must remain idempotent`);
    }
  });
});
