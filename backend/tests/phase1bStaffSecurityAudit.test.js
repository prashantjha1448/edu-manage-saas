import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { signAccessToken } from '../src/utils/jwt.js';
import { cacheKeys, invalidateCache } from '../src/utils/cache.js';
import { parseUserAgent, resolveApproxLocation } from '../src/utils/clientDevice.js';
import { ensureSchoolRbacSeeded } from '../src/middlewares/rbac.middleware.js';

describe('Phase 1B — Client Device & Location Parser Unit Tests', () => {
  it('parses desktop Chrome on macOS and localhost IP cleanly', () => {
    const parsed = parseUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36'
    );
    assert.equal(parsed.browser, 'Chrome');
    assert.equal(parsed.os, 'macOS');
    assert.equal(parsed.deviceType, 'Desktop');
    assert.equal(resolveApproxLocation({ ipAddress: '::ffff:127.0.0.1' }), 'Local Network');
  });

  it('parses mobile Safari / iOS and proxy geo headers accurately', () => {
    const parsed = parseUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1'
    );
    assert.equal(parsed.browser, 'Safari');
    assert.equal(parsed.os, 'iOS');
    assert.equal(parsed.deviceType, 'Mobile');
    assert.equal(
      resolveApproxLocation({
        headers: { 'x-vercel-ip-city': 'Jaipur', 'x-vercel-ip-country': 'IN' },
        ipAddress: '203.0.113.10',
      }),
      'Jaipur, IN'
    );
  });
});

describe('Phase 1B — Staff Accounts, Append-Only Login History, Sessions & Audit Logs (Live Neon)', () => {
  let server;
  let baseUrl;
  let dbReady = false;

  let schoolStarter;
  let schoolGrowth;
  const createdUserIds = [];

  let adminStarterToken;
  let adminGrowthToken;
  let clerkGrowthToken;

  let invitedUserId;
  let activeStaffId;
  let activeStaffEmail;
  let growthLibrarianRoleId;

  const request = async (path, { method = 'GET', token, body, headers = {} } = {}) => {
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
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
    const passHash = await bcrypt.hash('Phase1b#Pass123', 4);

    const { rows: plans } = await pool.query(
      `SELECT id, code, default_max_students, default_max_storage_mb
       FROM plans WHERE code IN ('starter', 'growth') AND is_active = TRUE`
    );
    const starter = plans.find((p) => p.code === 'starter') || plans[0];
    const growth = plans.find((p) => p.code === 'growth') || plans[0];

    const s1 = await pool.query(
      `INSERT INTO schools (name, code, email, phone) VALUES ($1, $2, $3, $4) RETURNING id`,
      [`Phase1B Starter ${suffix}`, `P1BS${suffix}`, `p1bs.${suffix}@test.local`, `+919833${suffix}`]
    );
    schoolStarter = s1.rows[0].id;

    const s2 = await pool.query(
      `INSERT INTO schools (name, code, email, phone) VALUES ($1, $2, $3, $4) RETURNING id`,
      [`Phase1B Growth ${suffix}`, `P1BG${suffix}`, `p1bg.${suffix}@test.local`, `+919844${suffix}`]
    );
    schoolGrowth = s2.rows[0].id;

    await Promise.all([ensureSchoolRbacSeeded(schoolStarter), ensureSchoolRbacSeeded(schoolGrowth)]);

    await pool.query(
      `INSERT INTO school_licenses (school_id, plan_id, starts_at, ends_at, status, max_students, max_teachers, max_admins, max_storage_mb)
       VALUES
         ($1, $2, NOW() - INTERVAL '1 day', NOW() + INTERVAL '365 days', 'active', $3, 50, 5, $4),
         ($5, $6, NOW() - INTERVAL '1 day', NOW() + INTERVAL '365 days', 'active', $7, 50, 5, $8)`,
      [
        schoolStarter, starter.id, starter.default_max_students, starter.default_max_storage_mb,
        schoolGrowth, growth.id, growth.default_max_students, growth.default_max_storage_mb,
      ]
    );

    const makeUser = async (name, emailPrefix) => {
      const email = `${emailPrefix}.${suffix}@test.local`;
      const { rows } = await pool.query(
        `INSERT INTO users (name, email, password_hash, is_active, account_status, onboarding_status)
         VALUES ($1, $2, $3, TRUE, 'active', 'active') RETURNING id, email`,
        [name, email, passHash]
      );
      createdUserIds.push(rows[0].id);
      return rows[0];
    };

    const adminS = await makeUser('Starter Admin', 'adm.s');
    const adminG = await makeUser('Growth Admin', 'adm.g');
    const clerkG = await makeUser('Growth Clerk', 'clk.g');
    const activeStaff = await makeUser('Active Librarian', 'lib.g');
    activeStaffId = activeStaff.id;
    activeStaffEmail = activeStaff.email;

    const { rows: roleRows } = await pool.query(
      `SELECT id FROM school_roles WHERE school_id = $1 AND code = 'librarian' LIMIT 1`,
      [schoolGrowth]
    );
    growthLibrarianRoleId = roleRows[0].id;

    await pool.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
       VALUES
         ($1, $5, 'admin', TRUE),
         ($2, $6, 'admin', TRUE),
         ($3, $6, 'clerk', TRUE),
         ($4, $6, 'librarian', TRUE)`,
      [adminS.id, adminG.id, clerkG.id, activeStaffId, schoolStarter, schoolGrowth]
    );

    adminStarterToken = signAccessToken({ userId: adminS.id, clientType: 'web' });
    adminGrowthToken = signAccessToken({ userId: adminG.id, clientType: 'web' });
    clerkGrowthToken = signAccessToken({ userId: clerkG.id, clientType: 'web' });
  });

  after(async () => {
    try {
      if (dbReady) {
        for (const sid of [schoolStarter, schoolGrowth].filter(Boolean)) {
          await pool.query(`DELETE FROM login_history WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM audit_logs WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM staff WHERE school_id = $1`, [sid]);
          await pool.query(`DELETE FROM teachers WHERE school_id = $1`, [sid]);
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
        const allUserIds = [...createdUserIds, invitedUserId].filter(Boolean);
        if (allUserIds.length > 0) {
          await pool.query(`DELETE FROM login_history WHERE user_id = ANY($1::int[])`, [allUserIds]);
          await pool.query(`DELETE FROM audit_logs WHERE actor_user_id = ANY($1::int[])`, [allUserIds]);
          await pool.query(`DELETE FROM refresh_tokens WHERE user_id = ANY($1::int[])`, [allUserIds]);
          await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [allUserIds]);
        }
      }
    } finally {
      if (server) {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
      }
    }
  });

  it('blocks creating custom staff accounts on Starter plan and allows passwordless invited creation on Growth plan', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    const { rows: starterRoles } = await pool.query(
      `SELECT id FROM school_roles WHERE school_id = $1 AND code = 'librarian' LIMIT 1`,
      [schoolStarter]
    );

    // Starter must still block custom staff accounts (403)
    const starterCreate = await request(`/schools/${schoolStarter}/admin/erp/staff-accounts`, {
      method: 'POST',
      token: adminStarterToken,
      body: {
        fullName: 'Starter Blocked Staff',
        email: `blocked.${Date.now()}@test.local`,
        mobile: '9876543210',
        employeeId: 'EMP-S-01',
        roleIds: [starterRoles[0].id],
      },
    });
    assert.equal(starterCreate.status, 403);

    // Growth rejects password field if supplied (strict schema -> 400)
    const withPassword = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts`, {
      method: 'POST',
      token: adminGrowthToken,
      body: {
        fullName: 'Should Fail Password',
        email: `badpass.${Date.now()}@test.local`,
        mobile: '9876543211',
        employeeId: 'EMP-G-00',
        roleIds: [growthLibrarianRoleId],
        password: 'SecretPassword123',
      },
    });
    assert.equal(withPassword.status, 400);

    // Growth creates passwordless invited staff account (201)
    const created = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts`, {
      method: 'POST',
      token: adminGrowthToken,
      body: {
        fullName: 'Meera Invited Librarian',
        email: `meera.${Date.now()}@test.local`,
        mobile: '9876543212',
        employeeId: 'EMP-G-101',
        roleIds: [growthLibrarianRoleId],
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.data.account_status, 'invited');
    assert.equal(created.json.data.onboarding_status, 'invited');
    invitedUserId = created.json.data.id;

    // Resend invite works cleanly
    const resend = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${invitedUserId}/resend-invite`, {
      method: 'POST',
      token: adminGrowthToken,
    });
    assert.equal(resend.status, 200);

    // Detail endpoint returns profile, roles & resolved permissions
    const detail = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${invitedUserId}`, {
      token: adminGrowthToken,
    });
    assert.equal(detail.status, 200);
    assert.equal(detail.json.data.profile.employee_code, 'EMP-G-101');
    assert.equal(detail.json.data.effectivePermissions['library.view'], true);
  });

  it('records failed and successful logins in append-only login_history and enforces session revoke, force logout, suspend/reactivate', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/125.0.0.0 Safari/537.36';

    // 1. Failed login attempt -> recorded in login_history
    const badLogin = await request('/auth/login', {
      method: 'POST',
      headers: { 'User-Agent': ua },
      body: { identifier: activeStaffEmail, password: 'WrongPassword!', clientType: 'web' },
    });
    assert.equal(badLogin.status, 401);

    // 2. Successful login -> returns accessToken and records success in login_history + session
    const goodLogin = await request('/auth/login', {
      method: 'POST',
      headers: { 'User-Agent': ua },
      body: { identifier: activeStaffEmail, password: 'Phase1b#Pass123', clientType: 'web' },
    });
    assert.equal(goodLogin.status, 200);
    const staffJwt1 = goodLogin.json.data.accessToken;

    // Staff can access library with jwt1
    const libOk1 = await request(`/schools/${schoolGrowth}/admin/erp/extras/library/books`, {
      token: staffJwt1,
    });
    assert.equal(libOk1.status, 200);

    // Inspect login_history
    const lhRes = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${activeStaffId}/login-history`, {
      token: adminGrowthToken,
    });
    assert.equal(lhRes.status, 200);
    assert.ok(lhRes.json.data.some((r) => r.status === 'failed' && r.failure_reason === 'password_mismatch'));
    assert.ok(lhRes.json.data.some((r) => r.status === 'success' && r.browser === 'Chrome' && r.os === 'macOS' && r.session_id));

    // Confirm login_history has NO edit/delete API (append-only)
    const delLh = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${activeStaffId}/login-history`, {
      method: 'DELETE',
      token: adminGrowthToken,
    });
    assert.ok([404, 405].includes(delLh.status));

    // 3. Revoke single active session -> staffJwt1 immediately returns 401
    const sessRes = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${activeStaffId}/sessions`, {
      token: adminGrowthToken,
    });
    assert.equal(sessRes.status, 200);
    const activeSession = sessRes.json.data.find((s) => s.is_active && s.session_id);
    assert.ok(activeSession);

    const revRes = await request(
      `/schools/${schoolGrowth}/admin/erp/staff-accounts/${activeStaffId}/sessions/${activeSession.session_id}/revoke`,
      { method: 'POST', token: adminGrowthToken }
    );
    assert.equal(revRes.status, 200);

    const blockedAfterRevoke = await request(`/schools/${schoolGrowth}/admin/erp/extras/library/books`, {
      token: staffJwt1,
    });
    assert.equal(blockedAfterRevoke.status, 401);

    // 4. Re-login and Force Logout -> new JWT rejected with 401
    await new Promise((r) => setTimeout(r, 1100)); // ensure iat >= previous second
    const login2 = await request('/auth/login', {
      method: 'POST',
      headers: { 'User-Agent': ua },
      body: { identifier: activeStaffEmail, password: 'Phase1b#Pass123', clientType: 'web' },
    });
    assert.equal(login2.status, 200);
    const staffJwt2 = login2.json.data.accessToken;

    const forceRes = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${activeStaffId}/force-logout`, {
      method: 'POST',
      token: adminGrowthToken,
    });
    assert.equal(forceRes.status, 200);

    const blockedAfterForce = await request(`/schools/${schoolGrowth}/admin/erp/extras/library/books`, {
      token: staffJwt2,
    });
    assert.equal(blockedAfterForce.status, 401);

    // 5. Suspend -> login blocked (403); Reactivate -> login succeeds (200)
    const suspRes = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${activeStaffId}/suspend`, {
      method: 'POST',
      token: adminGrowthToken,
      body: { reason: 'Security policy audit' },
    });
    assert.equal(suspRes.status, 200);

    const suspendedLogin = await request('/auth/login', {
      method: 'POST',
      body: { identifier: activeStaffEmail, password: 'Phase1b#Pass123', clientType: 'web' },
    });
    assert.equal(suspendedLogin.status, 403);

    const reactRes = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${activeStaffId}/reactivate`, {
      method: 'POST',
      token: adminGrowthToken,
    });
    assert.equal(reactRes.status, 200);

    const loginAfterReact = await request('/auth/login', {
      method: 'POST',
      body: { identifier: activeStaffEmail, password: 'Phase1b#Pass123', clientType: 'web' },
    });
    assert.equal(loginAfterReact.status, 200);
  });

  it('enforces tenant isolation, role permission checks, and structured severity/detail Audit Logs', async (t) => {
    if (!dbReady) return t.skip('NEON_DATABASE_URL not configured');

    // Cross-tenant isolation: Starter Admin cannot view Growth staff account
    const crossTenant = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${activeStaffId}`, {
      token: adminStarterToken,
    });
    assert.equal(crossTenant.status, 403);

    // Clerk without security.sessions.manage cannot suspend
    const unauthSuspend = await request(`/schools/${schoolGrowth}/admin/erp/staff-accounts/${activeStaffId}/suspend`, {
      method: 'POST',
      token: clerkGrowthToken,
      body: { reason: 'Unauthorized attempt' },
    });
    assert.equal(unauthSuspend.status, 403);

    // Audit Logs list returns critical event + eye-detail endpoint returns full metadata
    const auditList = await request(`/schools/${schoolGrowth}/admin/audit-logs?severity=critical`, {
      token: adminGrowthToken,
    });
    assert.equal(auditList.status, 200);
    const suspendLog = auditList.json.data.find((l) => l.action === 'staff_account.suspended');
    assert.ok(suspendLog);
    assert.equal(suspendLog.severity, 'critical');
    assert.ok(suspendLog.actor_role);
    assert.ok(suspendLog.summary);

    const detailRes = await request(`/schools/${schoolGrowth}/admin/audit-logs/${suspendLog.id}`, {
      token: adminGrowthToken,
    });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.json.data.metadata.reason, 'Security policy audit');
  });
});
