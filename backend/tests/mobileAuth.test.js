import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import express from 'express';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import {
  createAuthenticate,
  createRequireSchoolRole,
} from '../src/middlewares/auth.middleware.js';
import {
  getCurrentUser,
  loginWithPassword,
  refreshSession,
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
});
