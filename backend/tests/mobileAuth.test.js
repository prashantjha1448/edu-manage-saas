import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import express from 'express';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import {
  createAuthenticate,
  createRequireSchoolRole,
} from '../src/middlewares/auth.middleware.js';
import {
  findRefreshTokenByHash,
  findUserByEmail,
  findUserById,
  findUserByPhone,
  findUsersByCode,
  findUserSchoolRoles,
  revokeAllUserRefreshTokens,
  revokeRefreshToken,
  saveRefreshToken,
} from '../src/modules/auth/auth.repository.js';
import {
  getCurrentUser,
  initiateMobileLoginWith2fa,
  loginWithPassword,
  refreshSession,
  verifyMobileLogin2fa,
} from '../src/modules/auth/auth.service.js';
import { verifyAccessToken, verifyRefreshToken } from '../src/utils/jwt.js';

describe('A3 Mobile Login & clientType JWT Claim Security', () => {
  let mainServer;
  let mainBaseUrl;
  let mobileGuardServer;
  let mobileGuardBaseUrl;
  let passwordHash;

  const refreshStore = new Map();

  const makeDeps = (rolesByUser) => ({
    findUserByEmail: async (email) => {
      for (const [id, user] of Object.entries(rolesByUser)) {
        if (user.email === email) {
          return { id: Number(id), ...user, password_hash: passwordHash };
        }
      }
      return null;
    },
    findUserByPhone: async () => null,
    findUsersByCode: async () => [],
    findUserSchoolRoles: async (userId) => rolesByUser[userId]?.roles || [],
    findUserById: async (userId) =>
      rolesByUser[userId] ? { id: userId, ...rolesByUser[userId] } : null,
    saveRefreshToken: async ({ userId, tokenHash, expiresAt }) => {
      refreshStore.set(tokenHash, {
        user_id: userId,
        token_hash: tokenHash,
        expires_at: expiresAt,
        revoked_at: null,
      });
    },
    findRefreshTokenByHash: async (tokenHash) => refreshStore.get(tokenHash) || null,
    revokeRefreshToken: async (tokenHash, replacedByHash) => {
      const entry = refreshStore.get(tokenHash);
      if (entry) {
        entry.revoked_at = new Date();
        entry.replaced_by_token_hash = replacedByHash;
      }
    },
    revokeAllUserRefreshTokens: async () => {},
  });

  const testUsers = {
    10: {
      name: 'Only Admin',
      email: 'admin@school.in',
      phone: '+919800000101',
      is_active: true,
      roles: [{ school_id: 1, school_code: 'CHH', school_name: 'CHH School', role: 'admin' }],
    },
    20: {
      name: 'Dual Admin Teacher',
      email: 'dual@school.in',
      phone: '+919800000102',
      is_active: true,
      roles: [
        { school_id: 1, school_code: 'CHH', school_name: 'CHH School', role: 'admin' },
        { school_id: 1, school_code: 'CHH', school_name: 'CHH School', role: 'teacher' },
      ],
    },
  };

  before(async () => {
    passwordHash = await bcrypt.hash('SecretPass@123', 4);

    await new Promise((resolve) => {
      mainServer = app.listen(0, () => {
        mainBaseUrl = `http://127.0.0.1:${mainServer.address().port}`;
        resolve();
      });
    });

    const guardApp = express();
    const authMw = createAuthenticate({
      findUserById: async (userId) =>
        testUsers[userId] ? { id: userId, ...testUsers[userId] } : null,
    });
    const roleMw = createRequireSchoolRole({
      findUserRolesInSchool: async (userId) =>
        (testUsers[userId]?.roles || []).map((r) => r.role),
    });

    guardApp.get(
      '/schools/:schoolId/admin/dashboard',
      authMw,
      roleMw('admin'),
      (req, res) => {
        res.json({ success: true, roles: req.schoolRoles, clientType: req.clientType });
      }
    );

    guardApp.get(
      '/schools/:schoolId/teacher/homework',
      authMw,
      roleMw('admin', 'teacher'),
      (req, res) => {
        res.json({ success: true, roles: req.schoolRoles, clientType: req.clientType });
      }
    );

    guardApp.use(errorHandler);

    await new Promise((resolve) => {
      mobileGuardServer = guardApp.listen(0, () => {
        mobileGuardBaseUrl = `http://127.0.0.1:${mobileGuardServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => mainServer.close(resolve));
    await new Promise((resolve) => mobileGuardServer.close(resolve));
  });

  it('validates POST /api/v1/auth/mobile/login body with Zod and returns 400', async () => {
    const res = await fetch(`${mainBaseUrl}/api/v1/auth/mobile/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.message, 'Validation failed');
  });

  it('rejects admin-only mobile login with 403 and exact message', async () => {
    const deps = makeDeps(testUsers);
    await assert.rejects(
      () =>
        loginWithPassword(
          {
            identifier: 'admin@school.in',
            password: 'SecretPass@123',
            clientType: 'mobile',
          },
          deps
        ),
      {
        statusCode: 403,
        message: 'Admin access web par hai',
      }
    );
  });

  it('strips admin role from dual-role mobile login, embeds clientType=mobile in JWTs, and carries it across refresh', async () => {
    const deps = makeDeps(testUsers);
    const result = await loginWithPassword(
      {
        identifier: 'dual@school.in',
        password: 'SecretPass@123',
        clientType: 'mobile',
      },
      deps
    );

    assert.equal(result.clientType, 'mobile');
    assert.deepEqual(
      result.roles.map((r) => r.role),
      ['teacher']
    );
    assert.equal(verifyAccessToken(result.accessToken).clientType, 'mobile');
    assert.equal(verifyRefreshToken(result.refreshToken).clientType, 'mobile');

    const refreshed = await refreshSession(
      { rawRefreshToken: result.refreshToken },
      deps
    );
    assert.equal(refreshed.clientType, 'mobile');
    assert.equal(verifyAccessToken(refreshed.accessToken).clientType, 'mobile');
    assert.equal(verifyRefreshToken(refreshed.refreshToken).clientType, 'mobile');
  });

  it('blocks dual-role mobile token on admin routes (403) while allowing teacher routes and web admin routes', async () => {
    const deps = makeDeps(testUsers);
    const mobileSession = await loginWithPassword(
      {
        identifier: 'dual@school.in',
        password: 'SecretPass@123',
        clientType: 'mobile',
      },
      deps
    );

    // Dual-role mobile token on admin route -> 403
    const mobileAdminRes = await fetch(
      `${mobileGuardBaseUrl}/schools/1/admin/dashboard`,
      { headers: { Authorization: `Bearer ${mobileSession.accessToken}` } }
    );
    const mobileAdminBody = await mobileAdminRes.json();
    assert.equal(mobileAdminRes.status, 403);
    assert.equal(mobileAdminBody.message, 'Admin access web par hai');

    // Dual-role mobile token on teacher route -> 200 with admin stripped from req.schoolRoles
    const mobileTeacherRes = await fetch(
      `${mobileGuardBaseUrl}/schools/1/teacher/homework`,
      { headers: { Authorization: `Bearer ${mobileSession.accessToken}` } }
    );
    const mobileTeacherBody = await mobileTeacherRes.json();
    assert.equal(mobileTeacherRes.status, 200);
    assert.deepEqual(mobileTeacherBody.roles, ['teacher']);
    assert.equal(mobileTeacherBody.clientType, 'mobile');

    // Same dual-role user logged in on web -> 200 on admin route
    const webSession = await loginWithPassword(
      {
        identifier: 'dual@school.in',
        password: 'SecretPass@123',
        clientType: 'web',
      },
      deps
    );
    const webAdminRes = await fetch(
      `${mobileGuardBaseUrl}/schools/1/admin/dashboard`,
      { headers: { Authorization: `Bearer ${webSession.accessToken}` } }
    );
    const webAdminBody = await webAdminRes.json();
    assert.equal(webAdminRes.status, 200);
    assert.deepEqual(webAdminBody.roles, ['admin', 'teacher']);
    assert.equal(webAdminBody.clientType, 'web');

    // getCurrentUser also strips admin for mobile while keeping it for web
    const mobileMe = await getCurrentUser(20, 'mobile', deps);
    assert.deepEqual(
      mobileMe.roles.map((r) => r.role),
      ['teacher']
    );
    const webMe = await getCurrentUser(20, 'web', deps);
    assert.deepEqual(
      webMe.roles.map((r) => r.role),
      ['admin', 'teacher']
    );
  });

  it('requires OTP 2FA challenge/verify on mobile login while still blocking admin-only accounts before OTP', async () => {
    const baseDeps = makeDeps(testUsers);
    let issuedOtp = null;
    let consumed = false;
    const mfaDeps = {
      ...baseDeps,
      issueOtp: async ({ identifier, purpose }) => {
        issuedOtp = { id: 501, identifier, purpose, code: '654321' };
        return { expiresInSeconds: 600, devOtp: '654321' };
      },
      verifyOtpBeforeConsume: async ({ identifier, purpose, otp }) => {
        if (!issuedOtp || consumed || identifier !== issuedOtp.identifier || purpose !== issuedOtp.purpose || otp !== issuedOtp.code) {
          const err = new Error('Invalid OTP');
          err.statusCode = 400;
          throw err;
        }
        return issuedOtp.id;
      },
      consumeVerifiedOtp: async () => {
        consumed = true;
      },
    };

    // Admin-only blocked BEFORE OTP issuance
    await assert.rejects(
      () =>
        initiateMobileLoginWith2fa(
          { identifier: 'admin@school.in', password: 'SecretPass@123' },
          mfaDeps
        ),
      { statusCode: 403, message: 'Admin access web par hai' }
    );
    assert.equal(issuedOtp, null);

    // Dual-role gets MFA challenge without tokens
    const challenge = await initiateMobileLoginWith2fa(
      { identifier: 'dual@school.in', password: 'SecretPass@123' },
      mfaDeps
    );
    assert.equal(challenge.requires2fa, true);
    assert.ok(challenge.mfaToken);
    assert.equal(challenge.accessToken, undefined);

    // Wrong OTP fails
    await assert.rejects(
      () => verifyMobileLogin2fa({ mfaToken: challenge.mfaToken, otp: '111111' }, mfaDeps),
      { statusCode: 400 }
    );

    // Correct OTP issues mobile session with admin stripped
    const verified = await verifyMobileLogin2fa(
      { mfaToken: challenge.mfaToken, otp: '654321' },
      mfaDeps
    );
    assert.equal(verified.clientType, 'mobile');
    assert.deepEqual(
      verified.roles.map((r) => r.role),
      ['teacher']
    );
    assert.equal(verifyAccessToken(verified.accessToken).clientType, 'mobile');
  });
});

describe('A3 Live Neon DB Mobile Login & Refresh Persistence', () => {
  it(
    'persists hashed refresh_tokens, carries clientType=mobile on rotation, strips admin role, and rolls back cleanly',
    { skip: process.env.RUN_LIVE_DB_TESTS !== '1' },
    async () => {
      const client = await pool.connect();
      let liveServer;
      try {
        await client.query('BEGIN');

        const s = await client.query(
          `INSERT INTO schools (name, code) VALUES ('Tmp Mob School', 'TMP-MOB-1') RETURNING id`
        );
        const schoolId = s.rows[0].id;
        const hash = await bcrypt.hash('MobSecret@123', 4);

        const uAdmin = await client.query(
          `INSERT INTO users (name, email, phone, password_hash)
           VALUES ('Tmp Mob Admin', 'tmpmobadmin@school.in', '+919000000601', $1) RETURNING id`,
          [hash]
        );
        const uDual = await client.query(
          `INSERT INTO users (name, email, phone, password_hash)
           VALUES ('Tmp Mob Dual', 'tmpmobdual@school.in', '+919000000602', $1) RETURNING id`,
          [hash]
        );
        const adminUserId = uAdmin.rows[0].id;
        const dualUserId = uDual.rows[0].id;

        await client.query(
          `INSERT INTO user_school_roles (user_id, school_id, role)
           VALUES ($1, $3, 'admin'), ($2, $3, 'admin'), ($2, $3, 'teacher')`,
          [adminUserId, dualUserId, schoolId]
        );

        const liveDeps = {
          findUserByEmail: (email) => findUserByEmail(email, client),
          findUserByPhone: (phone) => findUserByPhone(phone, client),
          findUsersByCode: (code, sc) => findUsersByCode(code, sc, client),
          findUserSchoolRoles: (uid) => findUserSchoolRoles(uid, client),
          findUserById: (uid) => findUserById(uid, client),
          saveRefreshToken: (payload) => saveRefreshToken(payload, client),
          findRefreshTokenByHash: (h) => findRefreshTokenByHash(h, client),
          revokeRefreshToken: (h, rep) => revokeRefreshToken(h, rep, client),
          revokeAllUserRefreshTokens: (uid) => revokeAllUserRefreshTokens(uid, client),
        };

        // 1. Admin-only mobile login -> 403 and zero refresh_tokens written
        await client.query('SAVEPOINT sp_admin_only_mob');
        await assert.rejects(
          () =>
            loginWithPassword(
              {
                identifier: 'tmpmobadmin@school.in',
                password: 'MobSecret@123',
                clientType: 'mobile',
              },
              liveDeps
            ),
          { statusCode: 403, message: 'Admin access web par hai' }
        );
        const adminToks = await client.query(
          'SELECT COUNT(*)::int AS cnt FROM refresh_tokens WHERE user_id = $1',
          [adminUserId]
        );
        assert.equal(adminToks.rows[0].cnt, 0);
        await client.query('ROLLBACK TO SAVEPOINT sp_admin_only_mob');

        // 2. Dual-role mobile login -> strips admin, writes 1 active row in refresh_tokens
        const mobSession = await loginWithPassword(
          {
            identifier: 'tmpmobdual@school.in',
            password: 'MobSecret@123',
            clientType: 'mobile',
            userAgent: 'Dart/3.x',
            ipAddress: '127.0.0.1',
          },
          liveDeps
        );
        assert.deepEqual(
          mobSession.roles.map((r) => r.role),
          ['teacher']
        );
        assert.equal(verifyAccessToken(mobSession.accessToken).clientType, 'mobile');

        const toksAfterLogin = await client.query(
          'SELECT revoked_at FROM refresh_tokens WHERE user_id = $1',
          [dualUserId]
        );
        assert.equal(toksAfterLogin.rows.length, 1);
        assert.equal(toksAfterLogin.rows[0].revoked_at, null);

        // 3. Refresh carries clientType='mobile', revokes old row, and inserts rotated row
        const refreshed = await refreshSession(
          { rawRefreshToken: mobSession.refreshToken },
          liveDeps
        );
        assert.equal(refreshed.clientType, 'mobile');
        assert.equal(verifyAccessToken(refreshed.accessToken).clientType, 'mobile');
        assert.equal(verifyRefreshToken(refreshed.refreshToken).clientType, 'mobile');

        const toksAfterRefresh = await client.query(
          'SELECT revoked_at, replaced_by_token_hash FROM refresh_tokens WHERE user_id = $1 ORDER BY id',
          [dualUserId]
        );
        assert.equal(toksAfterRefresh.rows.length, 2);
        assert.ok(toksAfterRefresh.rows[0].revoked_at);
        assert.ok(toksAfterRefresh.rows[0].replaced_by_token_hash);
        assert.equal(toksAfterRefresh.rows[1].revoked_at, null);

        // 4. Refreshed mobile token blocks admin route on Express with real DB roles
        const liveApp = express();
        const authMw = createAuthenticate({
          findUserById: (uid) => findUserById(uid, client),
        });
        const roleMw = createRequireSchoolRole({
          findUserRolesInSchool: (uid, sid) =>
            findUserSchoolRoles(uid, client).then((rows) =>
              rows.filter((r) => r.school_id === sid).map((r) => r.role)
            ),
        });
        liveApp.get(
          '/schools/:schoolId/admin/dashboard',
          authMw,
          roleMw('admin'),
          (req, res) => res.json({ success: true })
        );
        liveApp.use(errorHandler);

        let liveBaseUrl;
        await new Promise((resolve) => {
          liveServer = liveApp.listen(0, () => {
            liveBaseUrl = `http://127.0.0.1:${liveServer.address().port}`;
            resolve();
          });
        });

        const adminRes = await fetch(
          `${liveBaseUrl}/schools/${schoolId}/admin/dashboard`,
          { headers: { Authorization: `Bearer ${refreshed.accessToken}` } }
        );
        const adminBody = await adminRes.json();
        assert.equal(adminRes.status, 403);
        assert.equal(adminBody.message, 'Admin access web par hai');
      } finally {
        if (liveServer) {
          await new Promise((resolve) => liveServer.close(resolve));
        }
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );
});
