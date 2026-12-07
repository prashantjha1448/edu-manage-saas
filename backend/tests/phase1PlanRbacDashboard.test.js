import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { cacheKeys, invalidateCache } from '../src/utils/cache.js';
import { signAccessToken } from '../src/utils/jwt.js';
import { createRequireErpWorkspaceAccess } from '../src/middlewares/auth.middleware.js';
import { ensureSchoolRbacSeeded } from '../src/middlewares/rbac.middleware.js';

describe('Phase 1 — ERP Workspace Access Middleware Unit Tests', () => {
  it('allows admin, principal, and custom roles on web while rejecting teachers and mobile tokens', async () => {
    const mw = createRequireErpWorkspaceAccess({
      findUserRolesInSchool: async (userId, schoolId) => {
        if (userId === 1 && schoolId === 10) return ['admin'];
        if (userId === 2 && schoolId === 10) return ['head_librarian'];
        if (userId === 3 && schoolId === 10) return ['teacher'];
        return [];
      },
    });

    // Web custom role allowed
    const reqLib = {
      user: { id: 2 },
      clientType: 'web',
      params: { schoolId: '10' },
      headers: {},
    };
    let nextCalled = false;
    await mw(reqLib, {}, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.deepEqual(reqLib.schoolRoles, ['head_librarian']);

    // Teacher-only rejected with 403
    await assert.rejects(
      mw({ user: { id: 3 }, clientType: 'web', params: { schoolId: '10' }, headers: {} }, {}, () => {}),
      (err) => err.statusCode === 403
    );

    // Mobile token rejected with 403
    await assert.rejects(
      mw({ user: { id: 2 }, clientType: 'mobile', params: { schoolId: '10' }, headers: {} }, {}, () => {}),
      (err) => err.statusCode === 403
    );

    // Unassigned school rejected with 403
    await assert.rejects(
      mw({ user: { id: 2 }, clientType: 'web', params: { schoolId: '99' }, headers: {} }, {}, () => {}),
      (err) => err.statusCode === 403
    );
  });
});

describe('Phase 1 — Live Neon DB Plan Gating, Dynamic RBAC, Principal Verification & Real Dashboard', () => {
  let server;
  let baseUrl;
  let dbReady = false;

  let schoolA;
  let schoolB;
  const createdUserIds = [];

  let adminAToken;
  let adminBToken;
  let staffUserId;
  let staffToken;
  let principalUserId;
  let principalToken;
  let candidateAdminId;
  let candidateAdminToken;

  let librarianRoleId;
  let accountantRoleId;
  let pendingAdminAssignmentId;

  const request = async (path, { method = 'GET', token, body } = {}) => {
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    if (!process.env.NEON_DATABASE_URL) return;
    try {
      await pool.query('SELECT 1');
      dbReady = true;
    } catch {
      return;
    }

    const suffix = `${Date.now().toString().slice(-6)}`;
    const hash = await bcrypt.hash('TestPass#123', 4);

    const { rows: plans } = await pool.query(
      `SELECT id, code, default_max_students, default_max_storage_mb, features
       FROM plans WHERE code IN ('starter', 'growth') AND is_active = TRUE`
    );
    const starter = plans.find((p) => p.code === 'starter') || plans[0];
    const growth = plans.find((p) => p.code === 'growth') || plans[0];

    // Create School A (starts on starter) & School B (growth)
    const schARes = await pool.query(
      `INSERT INTO schools (name, code, email, phone) VALUES ($1, $2, $3, $4) RETURNING id`,
      [`Phase1 RBAC Alpha ${suffix}`, `P1A${suffix}`, `p1a.${suffix}@test.local`, `+919811${suffix}`]
    );
    schoolA = schARes.rows[0].id;

    const schBRes = await pool.query(
      `INSERT INTO schools (name, code, email, phone) VALUES ($1, $2, $3, $4) RETURNING id`,
      [`Phase1 RBAC Beta ${suffix}`, `P1B${suffix}`, `p1b.${suffix}@test.local`, `+919822${suffix}`]
    );
    schoolB = schBRes.rows[0].id;

    await Promise.all([ensureSchoolRbacSeeded(schoolA), ensureSchoolRbacSeeded(schoolB)]);

    await pool.query(
      `INSERT INTO school_licenses (school_id, plan_id, starts_at, ends_at, status, max_students, max_teachers, max_admins, max_storage_mb)
       VALUES ($1, $2, NOW() - INTERVAL '1 day', NOW() + INTERVAL '365 days', 'active', $3, 50, 5, $4)`,
      [schoolA, starter.id, starter.default_max_students, starter.default_max_storage_mb]
    );
    await pool.query(
      `INSERT INTO school_licenses (school_id, plan_id, starts_at, ends_at, status, max_students, max_teachers, max_admins, max_storage_mb)
       VALUES ($1, $2, NOW() - INTERVAL '1 day', NOW() + INTERVAL '365 days', 'active', $3, 50, 5, $4)`,
      [schoolB, growth.id, growth.default_max_students, growth.default_max_storage_mb]
    );

    const makeUser = async (name, emailPrefix) => {
      const { rows } = await pool.query(
        `INSERT INTO users (name, email, password_hash, is_active, onboarding_status)
         VALUES ($1, $2, $3, TRUE, 'active') RETURNING id`,
        [name, `${emailPrefix}.${suffix}@test.local`, hash]
      );
      createdUserIds.push(rows[0].id);
      return rows[0].id;
    };

    const adminAId = await makeUser('Admin Alpha', 'admin.a');
    const adminBId = await makeUser('Admin Beta', 'admin.b');
    staffUserId = await makeUser('Staff Member', 'staff.a');
    principalUserId = await makeUser('Principal Alpha', 'principal.a');
    candidateAdminId = await makeUser('Candidate Admin', 'cand.a');

    await pool.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
       VALUES
         ($1, $5, 'admin', TRUE),
         ($2, $6, 'admin', TRUE),
         ($3, $5, 'principal', TRUE),
         ($4, $5, 'teacher', TRUE),
         ($7, $5, 'clerk', TRUE)`,
      [adminAId, adminBId, principalUserId, staffUserId, schoolA, schoolB, candidateAdminId]
    );

    adminAToken = signAccessToken({ userId: adminAId, clientType: 'web' });
    adminBToken = signAccessToken({ userId: adminBId, clientType: 'web' });
    principalToken = signAccessToken({ userId: principalUserId, clientType: 'web' });
    candidateAdminToken = signAccessToken({ userId: candidateAdminId, clientType: 'web' });
    staffToken = signAccessToken({ userId: staffUserId, clientType: 'web' });
  });

  after(async () => {
    try {
      if (dbReady) {
        for (const sid of [schoolA, schoolB].filter(Boolean)) {
          await pool.query(`DELETE FROM audit_logs WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM library_books WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM user_school_role_assignments WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_role_granular_permissions WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_roles WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_departments WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM user_school_roles WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_module_overrides WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM school_licenses WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM schools WHERE id = $1`, [sid]);
          await invalidateCache(cacheKeys.schoolLicense(sid));
        }
        if (createdUserIds.length > 0) {
          await pool.query(`DELETE FROM audit_logs WHERE actor_user_id = ANY($1::int[])`, [createdUserIds]);
          await pool.query(`DELETE FROM refresh_tokens WHERE user_id = ANY($1::int[])`, [createdUserIds]);
          await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [createdUserIds]);
        }
      }
    } finally {
      if (server) {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
      }
    }
  });

  it('enforces Starter plan gating for custom roles and module overrides', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    // Starter blocks custom role creation (403)
    const starterRoleAttempt = await request(`/schools/${schoolA}/admin/erp/rbac/roles`, {
      method: 'POST',
      token: adminAToken,
      body: {
        name: 'Head Librarian',
        permissions: [{ permissionKey: 'library.view', scope: 'department', isAllowed: true }],
      },
    });
    assert.equal(starterRoleAttempt.status, 403);

    // Starter blocks labs even for admin (403)
    const starterLabs = await request(`/schools/${schoolA}/admin/erp/labs`, {
      token: adminAToken,
    });
    assert.equal(starterLabs.status, 403);

    // Upgrade School A to Growth
    const { rows: growthRows } = await pool.query(`SELECT id FROM plans WHERE code = 'growth' LIMIT 1`);
    await pool.query(`UPDATE school_licenses SET plan_id = $1 WHERE school_id = $2`, [growthRows[0].id, schoolA]);
    await invalidateCache(cacheKeys.schoolLicense(schoolA));

    // Labs is STILL disabled on Growth until Super Admin adds school_module_overrides
    const growthLabsLocked = await request(`/schools/${schoolA}/admin/erp/labs`, {
      token: adminAToken,
    });
    assert.equal(growthLabsLocked.status, 403);

    // Enable labs via school_module_overrides
    await pool.query(
      `INSERT INTO school_module_overrides (school_id, module_code, is_enabled, reason)
       VALUES ($1, 'labs', TRUE, 'Phase 1 override test')
       ON CONFLICT (school_id, module_code) DO UPDATE SET is_enabled = TRUE`,
      [schoolA]
    );
    await invalidateCache(cacheKeys.schoolLicense(schoolA));

    const labsOverridden = await request(`/schools/${schoolA}/admin/erp/labs`, {
      token: adminAToken,
    });
    assert.equal(labsOverridden.status, 200);
    assert.equal(labsOverridden.json?.data?.enabled, true);
  });

  it('creates custom DB roles, enforces module isolation (Librarian cannot open Finance), and supports multi-role union', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    const libRes = await request(`/schools/${schoolA}/admin/erp/rbac/roles`, {
      method: 'POST',
      token: adminAToken,
      body: {
        name: 'Head Librarian',
        code: 'head_librarian',
        description: 'Library catalog & circulation',
        permissions: [
          { permissionKey: 'dashboard.view', scope: 'school', isAllowed: true },
          { permissionKey: 'library.view', scope: 'department', isAllowed: true },
          { permissionKey: 'library.books.create', scope: 'department', isAllowed: true },
          { permissionKey: 'library.issue', scope: 'department', isAllowed: true },
          { permissionKey: 'library.return', scope: 'department', isAllowed: true },
        ],
      },
    });
    assert.equal(libRes.status, 201);
    librarianRoleId = libRes.json.data.id;

    // Duplicate role test
    const dupRes = await request(`/schools/${schoolA}/admin/erp/rbac/roles/${librarianRoleId}/duplicate`, {
      method: 'POST',
      token: adminAToken,
      body: { name: 'Night Librarian', code: 'night_librarian' },
    });
    assert.equal(dupRes.status, 201);

    // Junior Accountant role
    const accRes = await request(`/schools/${schoolA}/admin/erp/rbac/roles`, {
      method: 'POST',
      token: adminAToken,
      body: {
        name: 'Junior Accountant',
        code: 'junior_accountant',
        permissions: [
          { permissionKey: 'finance.view', scope: 'school', isAllowed: true },
          { permissionKey: 'finance.fees.collect', scope: 'school', isAllowed: true },
        ],
      },
    });
    assert.equal(accRes.status, 201);
    accountantRoleId = accRes.json.data.id;

    // Assign Head Librarian to staffUserId
    const assignLib = await request(`/schools/${schoolA}/admin/erp/rbac/assignments`, {
      method: 'POST',
      token: adminAToken,
      body: { userId: staffUserId, roleId: librarianRoleId },
    });
    assert.equal(assignLib.status, 201);

    // Role users endpoint lists assigned user
    const roleUsersRes = await request(`/schools/${schoolA}/admin/erp/rbac/roles/${librarianRoleId}/users`, {
      token: adminAToken,
    });
    assert.equal(roleUsersRes.status, 200);
    assert.ok(roleUsersRes.json.data.users.some((u) => Number(u.user_id) === Number(staffUserId)));

    // Login as Staff User via auth/login and inspect roles returned
    const staffEmailRes = await pool.query(`SELECT email FROM users WHERE id = $1`, [staffUserId]);
    const loginRes = await request('/auth/login', {
      method: 'POST',
      body: {
        identifier: staffEmailRes.rows[0].email,
        password: 'TestPass#123',
        clientType: 'web',
      },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.json.data.roles.some((r) => r.role === 'head_librarian' && r.school_id === schoolA));

    // Session meta has Library perms only, NO Finance or Admissions
    const metaRes = await request(`/schools/${schoolA}/admin/session-meta`, { token: staffToken });
    assert.equal(metaRes.status, 200);
    assert.equal(metaRes.json.data.permissions['library.view'], true);
    assert.equal(metaRes.json.data.permissions['finance.view'], false);
    assert.equal(metaRes.json.data.permissions['fees.manage'], false);
    assert.equal(metaRes.json.data.permissions['admissions.manage'], false);

    // Librarian can create & list library books (201/200)
    const addBookRes = await request(`/schools/${schoolA}/admin/erp/extras/library/books`, {
      method: 'POST',
      token: staffToken,
      body: { title: 'Clean Architecture', author: 'Robert C. Martin', totalCopies: 4 },
    });
    assert.equal(addBookRes.status, 201);

    // Librarian is strictly blocked (403) from Finance, Inventory, Admissions, RBAC, and School B
    const finHeadsForbidden = await request(`/schools/${schoolA}/admin/erp/finance/heads`, { token: staffToken });
    assert.equal(finHeadsForbidden.status, 403);

    const invForbidden = await request(`/schools/${schoolA}/admin/erp/extras/inventory`, { token: staffToken });
    assert.equal(invForbidden.status, 403);

    const admForbidden = await request(`/schools/${schoolA}/admin/erp/lifecycle/enquiries`, { token: staffToken });
    assert.equal(admForbidden.status, 403);

    const crossTenantForbidden = await request(`/schools/${schoolB}/admin/dashboard`, { token: staffToken });
    assert.equal(crossTenantForbidden.status, 403);

    // Dashboard omits Finance from Librarian
    const libDash = await request(`/schools/${schoolA}/admin/dashboard`, { token: staffToken });
    assert.equal(libDash.status, 200);
    assert.equal(libDash.json.data.financeOverview, null);
    assert.equal(libDash.json.data.fees, null);
    assert.equal(libDash.json.data.operationsOverview.library.total_titles, 1);

    // Multi-role union: ALSO assign Junior Accountant to staffUserId
    const assignAcc = await request(`/schools/${schoolA}/admin/erp/rbac/assignments`, {
      method: 'POST',
      token: adminAToken,
      body: { userId: staffUserId, roleId: accountantRoleId },
    });
    assert.equal(assignAcc.status, 201);

    const finHeadsAllowed = await request(`/schools/${schoolA}/admin/erp/finance/heads`, { token: staffToken });
    assert.equal(finHeadsAllowed.status, 200);

    // Still cannot delete expenses (missing finance.expenses.approve)
    const expDeleteBlocked = await request(`/schools/${schoolA}/admin/erp/finance/expenses/999`, {
      method: 'DELETE',
      token: staffToken,
    });
    assert.equal(expDeleteBlocked.status, 403);
  });

  it('requires Principal verification before a newly assigned School Admin gains admin access', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    const { rows: adminRoleRows } = await pool.query(
      `SELECT id FROM school_roles WHERE school_id = $1 AND code = 'admin' LIMIT 1`,
      [schoolA]
    );
    const schoolAAdminRoleId = adminRoleRows[0].id;

    // Admin A assigns 'admin' role to Candidate Admin (School A already has active Principal -> must be pending)
    const assignRes = await request(`/schools/${schoolA}/admin/erp/rbac/assignments`, {
      method: 'POST',
      token: adminAToken,
      body: { userId: candidateAdminId, roleId: schoolAAdminRoleId },
    });
    assert.equal(assignRes.status, 201);
    assert.equal(assignRes.json.data.pendingPrincipalVerification, true);
    pendingAdminAssignmentId = assignRes.json.data.id;

    // Candidate cannot open Finance (still only has Clerk permissions, unverified admin is NOT active)
    const blockedBeforeVerify = await request(`/schools/${schoolA}/admin/erp/finance/heads`, {
      token: candidateAdminToken,
    });
    assert.equal(blockedBeforeVerify.status, 403);

    // Non-principal Admin A cannot self-verify admin role (403)
    const nonPrincipalVerify = await request(
      `/schools/${schoolA}/admin/erp/rbac/assignments/${pendingAdminAssignmentId}/verify-admin`,
      { method: 'POST', token: adminAToken }
    );
    assert.equal(nonPrincipalVerify.status, 403);

    // Principal verifies the assignment
    const verifyRes = await request(
      `/schools/${schoolA}/admin/erp/rbac/assignments/${pendingAdminAssignmentId}/verify-admin`,
      { method: 'POST', token: principalToken }
    );
    assert.equal(verifyRes.status, 200);

    // Candidate now has full verified School Admin access to Finance
    const allowedAfterVerify = await request(`/schools/${schoolA}/admin/erp/finance/heads`, {
      token: candidateAdminToken,
    });
    assert.equal(allowedAfterVerify.status, 200);
  });

  it('returns real tenant DB counts on Dashboard with zero fake data and strict School A vs School B isolation', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    // School B has zero students/payments/books -> must return exact zeros
    const dashB = await request(`/schools/${schoolB}/admin/dashboard`, { token: adminBToken });
    assert.equal(dashB.status, 200);
    assert.equal(dashB.json.data.schoolOverview.activeStudents, 0);
    assert.equal(dashB.json.data.financeOverview.collectedPaise, 0);
    assert.equal(dashB.json.data.operationsOverview.library.total_titles, 0);

    // School B Admin cannot read School A dashboard
    const crossRead = await request(`/schools/${schoolA}/admin/dashboard`, { token: adminBToken });
    assert.equal(crossRead.status, 403);
  });
});
