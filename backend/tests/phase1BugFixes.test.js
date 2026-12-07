import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { signAccessToken } from '../src/utils/jwt.js';
import { getEffectivePermissionsForRoles } from '../src/middlewares/rbac.middleware.js';
import { createRateLimiter, resolveRateLimitKey } from '../src/utils/rateLimiter.js';

describe('Phase 1 Fixes — RBAC Resolution & Rate Limiter Headers', () => {
  it('computes multi-role union safely without locking out admin or losing overrides', async () => {
    const fakeDb = {
      query: async () => ({
        rows: [
          { role: 'teacher', permission_key: 'fees.manage', is_allowed: true },
          { role: 'teacher', permission_key: 'attendance.manage', is_allowed: false },
          { role: 'admin', permission_key: 'settings.manage', is_allowed: false },
        ],
      }),
    };

    const teacherPerms = await getEffectivePermissionsForRoles(
      { schoolId: 1, roles: ['teacher'] },
      fakeDb
    );
    assert.equal(teacherPerms['fees.manage'], true);
    assert.equal(teacherPerms['attendance.manage'], false);

    const dualPerms = await getEffectivePermissionsForRoles(
      { schoolId: 1, roles: ['admin', 'teacher'] },
      fakeDb
    );
    assert.equal(dualPerms['settings.manage'], true);
    assert.equal(dualPerms['attendance.manage'], true);
    assert.equal(dualPerms['fees.manage'], true);
  });

  it('keys tenant-user rate limits per verified user & school and ignores invalid Bearer tokens', () => {
    const tokUser1School10 = signAccessToken({ userId: 101, clientType: 'web' });
    const tokUser2School10 = signAccessToken({ userId: 102, clientType: 'web' });

    const k1 = resolveRateLimitKey(
      {
        ip: '203.0.113.5',
        originalUrl: '/api/v1/schools/10/admin/erp/setup/classes',
        headers: { authorization: `Bearer ${tokUser1School10}` },
      },
      'tenant-user'
    );
    const k2 = resolveRateLimitKey(
      {
        ip: '203.0.113.5',
        originalUrl: '/api/v1/schools/10/admin/erp/setup/classes',
        headers: { authorization: `Bearer ${tokUser2School10}` },
      },
      'tenant-user'
    );
    const kSpoof = resolveRateLimitKey(
      {
        ip: '203.0.113.5',
        originalUrl: '/api/v1/schools/10/admin/erp/setup/classes',
        headers: { authorization: 'Bearer forged.jwt.token' },
      },
      'tenant-user'
    );

    assert.equal(k1, 'school:10:user:101');
    assert.equal(k2, 'school:10:user:102');
    assert.notEqual(k1, k2);
    assert.match(kSpoof, /^school:10:ip:/);
  });

  it('emits 429 JSON with explicit Retry-After header when limiter saturates', async () => {
    const testApp = express();
    const limiter = createRateLimiter({
      windowMs: 30_000,
      max: 2,
      prefix: 'rl:test-p1-429',
      message: 'Rate cap reached.',
    });
    testApp.get('/ping', limiter, (_req, res) => res.json({ ok: true }));

    let srv;
    let url;
    await new Promise((resolve) => {
      srv = testApp.listen(0, () => {
        url = `http://127.0.0.1:${srv.address().port}`;
        resolve();
      });
    });

    try {
      const r1 = await fetch(`${url}/ping`);
      const r2 = await fetch(`${url}/ping`);
      const r3 = await fetch(`${url}/ping`);
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r3.status, 429);
      const retryAfter = Number(r3.headers.get('retry-after'));
      assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1);
      const body = await r3.json();
      assert.equal(body.code, 'RATE_LIMITED');
      assert.ok(body.retryAfterSeconds >= 1);
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  });
});

describe('Phase 1 Fixes — Live DB Attendance, Leave Approval & Settings Permission Matrix', () => {
  let server;
  let baseUrl;
  let dbAvailable = false;
  let schoolId;
  let adminUserId;
  let teacherUserId;
  let token;

  const api = async (path, { method = 'GET', body } = {}) => {
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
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
      dbAvailable = true;
    } catch {
      return;
    }

    const suffix = `${Date.now().toString().slice(-6)}`;
    const { rows: planRows } = await pool.query(
      `SELECT id, default_max_students, default_max_storage_mb, features FROM plans WHERE is_active = TRUE ORDER BY id ASC LIMIT 1`
    );
    const plan = planRows[0];

    const schRes = await pool.query(
      `INSERT INTO schools (name, code, email, phone)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [`Phase1 BugFix School ${suffix}`, `TSTP1BF${suffix}`, `p1bf.${suffix}@test.local`, `+919911${suffix.slice(-6)}`]
    );
    schoolId = schRes.rows[0].id;

    await pool.query(
      `INSERT INTO school_licenses (school_id, plan_id, starts_at, ends_at, status, max_students, max_storage_mb, feature_flags)
       VALUES ($1, $2, NOW() - INTERVAL '1 day', NOW() + INTERVAL '365 days', 'active', $3, $4, $5::jsonb)`,
      [
        schoolId,
        plan.id,
        plan.default_max_students,
        plan.default_max_storage_mb,
        JSON.stringify({ ...(plan.features || {}), leaves: true, attendance: true }),
      ]
    );

    const adminRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, is_active)
       VALUES ($1, $2, 'hash-placeholder', TRUE) RETURNING id`,
      [`Admin P1BF ${suffix}`, `admin.p1bf.${suffix}@test.local`]
    );
    adminUserId = adminRes.rows[0].id;
    await pool.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active) VALUES ($1, $2, 'admin', TRUE)`,
      [adminUserId, schoolId]
    );

    const teacherUserRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, is_active)
       VALUES ($1, $2, 'hash-placeholder', TRUE) RETURNING id`,
      [`Teacher P1BF ${suffix}`, `teacher.p1bf.${suffix}@test.local`]
    );
    teacherUserId = teacherUserRes.rows[0].id;
    await pool.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active) VALUES ($1, $2, 'teacher', TRUE)`,
      [teacherUserId, schoolId]
    );

    token = signAccessToken({ userId: adminUserId, clientType: 'web' });
  });

  after(async () => {
    if (dbAvailable && schoolId) {
      await pool.query(`DELETE FROM audit_logs WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM school_role_permissions WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM leaves WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM employee_attendance WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM student_attendance WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM enrollments WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM students WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM staff WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM teachers WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM sections WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM classes WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM academic_years WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM user_school_roles WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM school_licenses WHERE school_id = $1`, [schoolId]);
      await pool.query(`DELETE FROM schools WHERE id = $1`, [schoolId]);
      const uids = [adminUserId, teacherUserId].filter(Boolean);
      if (uids.length > 0) {
        await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [uids]);
      }
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('marks student attendance via enrollment_id, employee attendance via teacher/staff FK, approves leaves, and computes summary cleanly', async (t) => {
    if (!dbAvailable) {
      t.skip('NEON_DATABASE_URL not reachable');
      return;
    }

    const ayRes = await pool.query(
      `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
       VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE) RETURNING id`,
      [schoolId]
    );
    const clsRes = await pool.query(
      `INSERT INTO classes (school_id, name, display_order) VALUES ($1, 'Class 6', 6) RETURNING id`,
      [schoolId]
    );
    const secRes = await pool.query(
      `INSERT INTO sections (school_id, class_id, name) VALUES ($1, $2, 'A') RETURNING id`,
      [schoolId, clsRes.rows[0].id]
    );
    const stuRes = await pool.query(
      `INSERT INTO students (school_id, scholar_number, full_name, dob, gender, status)
       VALUES ($1, 'SCH-ATT-01', 'Kabir Verma', '2014-05-10', 'male', 'active') RETURNING id`,
      [schoolId]
    );
    await pool.query(
      `INSERT INTO enrollments (school_id, student_id, academic_year_id, class_id, section_id, status)
       VALUES ($1, $2, $3, $4, $5, 'active')`,
      [schoolId, stuRes.rows[0].id, ayRes.rows[0].id, clsRes.rows[0].id, secRes.rows[0].id]
    );
    const tchRes = await pool.query(
      `INSERT INTO teachers (school_id, user_id, employee_code, status)
       VALUES ($1, $2, 'TCH-ATT-1', 'active') RETURNING id`,
      [schoolId, teacherUserId]
    );
    const stfRes = await pool.query(
      `INSERT INTO staff (school_id, full_name, staff_type, employee_code, status)
       VALUES ($1, 'Ramesh Guard', 'guard', 'GRD-ATT-1', 'active') RETURNING id`,
      [schoolId]
    );

    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);

    // 1. Student attendance sheet + bulk upsert + re-upsert
    const stuGet = await api(`/schools/${schoolId}/admin/erp/attendance/students?classId=${clsRes.rows[0].id}&date=${today}`);
    assert.equal(stuGet.status, 200);
    assert.equal(stuGet.json.data.length, 1);

    const stuSave1 = await api(`/schools/${schoolId}/admin/erp/attendance/students/bulk`, {
      method: 'POST',
      body: {
        classId: clsRes.rows[0].id,
        sectionId: secRes.rows[0].id,
        attendanceDate: today,
        entries: [{ studentId: stuRes.rows[0].id, status: 'present' }],
      },
    });
    assert.equal(stuSave1.status, 200);
    assert.equal(stuSave1.json.data.savedCount, 1);

    // Update same student to absent (verifies ON CONFLICT (student_id, attendance_date))
    const stuSave2 = await api(`/schools/${schoolId}/admin/erp/attendance/students/bulk`, {
      method: 'POST',
      body: {
        classId: clsRes.rows[0].id,
        attendanceDate: today,
        entries: [{ studentId: stuRes.rows[0].id, status: 'absent', remarks: 'Medical' }],
      },
    });
    assert.equal(stuSave2.status, 200);

    // 2. Employee attendance (both teacher with user_id AND guard without user_id)
    const empGet1 = await api(`/schools/${schoolId}/admin/erp/attendance/employees?date=${today}`);
    assert.equal(empGet1.status, 200);
    assert.equal(empGet1.json.data.length, 2);

    const empSave = await api(`/schools/${schoolId}/admin/erp/attendance/employees/bulk`, {
      method: 'POST',
      body: {
        attendanceDate: today,
        entries: [
          { employeeType: 'teacher', employeeId: tchRes.rows[0].id, status: 'present' },
          { employeeType: 'staff', employeeId: stfRes.rows[0].id, status: 'late' },
        ],
      },
    });
    assert.equal(empSave.status, 200);
    assert.equal(empSave.json.data.savedCount, 2);

    const empGet2 = await api(`/schools/${schoolId}/admin/erp/attendance/employees?date=${today}`);
    assert.equal(empGet2.status, 200);
    const guardRow = empGet2.json.data.find((r) => r.employee_type === 'staff');
    assert.equal(guardRow.status, 'late');

    // 3. Monthly summary & low-attendance alert
    const sumRes = await api(`/schools/${schoolId}/admin/erp/attendance/summary?month=${month}`);
    assert.equal(sumRes.status, 200);
    assert.equal(sumRes.json.data.studentMonthly.absent, 1);
    assert.equal(sumRes.json.data.employeeMonthly.present, 1);
    assert.equal(sumRes.json.data.lowAttendanceAlerts.length, 1);

    // 4. Leave approval
    const lvRes = await pool.query(
      `INSERT INTO leaves (school_id, teacher_id, applied_by_user_id, leave_type, start_date, end_date, reason, status)
       VALUES ($1, $2, $3, 'sick', CURRENT_DATE, CURRENT_DATE + 1, 'Fever', 'pending') RETURNING id`,
      [schoolId, tchRes.rows[0].id, teacherUserId]
    );
    const approveRes = await api(`/schools/${schoolId}/admin/erp/attendance/leaves/${lvRes.rows[0].id}`, {
      method: 'PATCH',
      body: { status: 'approved', reviewNote: 'Approved' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.data.status, 'approved');
  });

  it('loads and persists Settings permission matrix without audit entity_id 22P02 errors', async (t) => {
    if (!dbAvailable) {
      t.skip('NEON_DATABASE_URL not reachable');
      return;
    }

    const get1 = await api(`/schools/${schoolId}/admin/erp/reports/permissions-matrix`);
    assert.equal(get1.status, 200);
    assert.ok(get1.json.data.roles.includes('driver'));
    assert.ok(get1.json.data.catalog.length >= 13);
    assert.equal(get1.json.data.matrix.driver['academics.manage'], false);

    // Previously crashed with 400 "Invalid input data" because audit_logs.entity_id rejected "driver:academics.manage"
    const putOk = await api(`/schools/${schoolId}/admin/erp/reports/permissions-matrix`, {
      method: 'PUT',
      body: { role: 'driver', permissionKey: 'academics.manage', isAllowed: true },
    });
    assert.equal(putOk.status, 200);
    assert.equal(putOk.json.data.matrix.driver['academics.manage'], true);

    // Reload matrix and confirm persistence
    const get2 = await api(`/schools/${schoolId}/admin/erp/reports/permissions-matrix`);
    assert.equal(get2.status, 200);
    assert.equal(get2.json.data.matrix.driver['academics.manage'], true);

    // Reject unknown permissionKey and protect admin settings.manage
    const badPerm = await api(`/schools/${schoolId}/admin/erp/reports/permissions-matrix`, {
      method: 'PUT',
      body: { role: 'driver', permissionKey: 'nonexistent.perm', isAllowed: true },
    });
    assert.equal(badPerm.status, 400);

    const lockOut = await api(`/schools/${schoolId}/admin/erp/reports/permissions-matrix`, {
      method: 'PUT',
      body: { role: 'admin', permissionKey: 'settings.manage', isAllowed: false },
    });
    assert.equal(lockOut.status, 400);
  });
});
