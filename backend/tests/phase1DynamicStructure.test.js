import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { signAccessToken } from '../src/utils/jwt.js';
import { createSectionSchema } from '../src/modules/schools/schools.schema.js';
import { addSection } from '../src/modules/schools/schools.service.js';
import { normalizeSectionName } from '../src/modules/schoolAdmin/shared.js';

describe('Phase 1 — Dynamic Academic Structure Unit Validation', () => {
  it('normalizes single-letter section names cleanly while preserving custom multi-character names', () => {
    assert.equal(normalizeSectionName(' a '), 'A');
    assert.equal(normalizeSectionName('Commerce-A'), 'Commerce-A');
    assert.equal(normalizeSectionName('  Computer Science  '), 'Computer Science');
    assert.equal(normalizeSectionName('Blue House'), 'Blue House');
  });

  it('validates custom section names up to 50 characters and rejects longer values', async () => {
    const valid = createSectionSchema.parse({
      name: 'Computer Science & Robotics Lab',
      capacity: 45,
    });
    assert.equal(valid.name, 'Computer Science & Robotics Lab');

    assert.throws(() =>
      createSectionSchema.parse({ name: 'X'.repeat(51), capacity: 30 })
    );

    const svcRes = await addSection(
      { schoolId: 1, classId: 5, name: 'Commerce-A', capacity: 35 },
      { createSection: async (args) => args }
    );
    assert.equal(svcRes.name, 'Commerce-A');
  });
});

describe('Phase 1 — Live DB Integration, Reordering, Dependency Protection & Tenant Isolation', () => {
  let server;
  let baseUrl;
  let dbAvailable = false;
  const createdSchoolIds = [];
  const createdUserIds = [];

  let schoolA;
  let schoolB;
  let tokenA;
  let tokenB;

  const api = async (path, { method = 'GET', token, body } = {}) => {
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
      dbAvailable = true;
    } catch {
      return;
    }

    const suffix = `${Date.now().toString().slice(-6)}`;
    const { rows: planRows } = await pool.query(`SELECT id, default_max_students, default_max_storage_mb, features FROM plans WHERE is_active = TRUE ORDER BY id ASC LIMIT 1`);
    const plan = planRows[0];

    const createTenant = async (label, code) => {
      const sRes = await pool.query(
        `INSERT INTO schools (name, code, email, phone)
         VALUES ($1, $2, $3, $4) RETURNING id, name, code`,
        [label, code, `${code.toLowerCase()}@test.local`, `+919900${suffix.slice(-6)}`]
      );
      const sch = sRes.rows[0];
      createdSchoolIds.push(sch.id);

      await pool.query(
        `INSERT INTO school_licenses (school_id, plan_id, starts_at, ends_at, status, max_students, max_storage_mb, feature_flags)
         VALUES ($1, $2, NOW() - INTERVAL '1 day', NOW() + INTERVAL '365 days', 'active', $3, $4, $5::jsonb)`,
        [sch.id, plan.id, plan.default_max_students, plan.default_max_storage_mb, JSON.stringify(plan.features || {})]
      );

      const uRes = await pool.query(
        `INSERT INTO users (name, email, password_hash, is_active)
         VALUES ($1, $2, 'hash-placeholder', TRUE) RETURNING id, name, email`,
        [`Admin ${code}`, `admin.${code.toLowerCase()}@test.local`]
      );
      const usr = uRes.rows[0];
      createdUserIds.push(usr.id);

      await pool.query(
        `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
         VALUES ($1, $2, 'admin', TRUE)`,
        [usr.id, sch.id]
      );

      const token = signAccessToken({ userId: usr.id, clientType: 'web' });
      return { sch, usr, token };
    };

    const a = await createTenant(`Test School Alpha ${suffix}`, `TSTA${suffix}`);
    const b = await createTenant(`Test School Beta ${suffix}`, `TSTB${suffix}`);
    schoolA = a.sch;
    schoolB = b.sch;
    tokenA = a.token;
    tokenB = b.token;
  });

  after(async () => {
    if (dbAvailable && createdSchoolIds.length > 0) {
      await pool.query(`DELETE FROM audit_logs WHERE school_id = ANY($1::int[])`, [createdSchoolIds]);
      await pool.query(`DELETE FROM enrollments WHERE school_id = ANY($1::int[])`, [createdSchoolIds]);
      await pool.query(`DELETE FROM students WHERE school_id = ANY($1::int[])`, [createdSchoolIds]);
      await pool.query(`DELETE FROM sections WHERE school_id = ANY($1::int[])`, [createdSchoolIds]);
      await pool.query(`DELETE FROM classes WHERE school_id = ANY($1::int[])`, [createdSchoolIds]);
      await pool.query(`DELETE FROM academic_years WHERE school_id = ANY($1::int[])`, [createdSchoolIds]);
      await pool.query(`DELETE FROM user_school_roles WHERE school_id = ANY($1::int[])`, [createdSchoolIds]);
      await pool.query(`DELETE FROM school_licenses WHERE school_id = ANY($1::int[])`, [createdSchoolIds]);
      await pool.query(`DELETE FROM school_sites WHERE school_id = ANY($1::int[])`, [createdSchoolIds]);
      await pool.query(`DELETE FROM schools WHERE id = ANY($1::int[])`, [createdSchoolIds]);
      if (createdUserIds.length > 0) {
        await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [createdUserIds]);
      }
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('allows independent class & custom section structures per school with strict tenant isolation', async (t) => {
    if (!dbAvailable) {
      t.skip('NEON_DATABASE_URL not reachable in current environment');
      return;
    }

    // Create Academic Year in School A (classes still work optionally with or without academicYearId)
    const ayA = await api(`/schools/${schoolA.id}/admin/erp/setup/academic-years`, {
      method: 'POST',
      token: tokenA,
      body: { name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: true },
    });
    assert.equal(ayA.status, 201);
    const yearAId = ayA.json.data.id;

    // School A adds Nursery (session-agnostic), LKG (linked optionally to yearAId), Class 1
    const cNur = await api(`/schools/${schoolA.id}/admin/erp/setup/classes`, {
      method: 'POST',
      token: tokenA,
      body: { name: 'Nursery', displayOrder: 1, allowStudentLogin: false },
    });
    const cLkg = await api(`/schools/${schoolA.id}/admin/erp/setup/classes`, {
      method: 'POST',
      token: tokenA,
      body: { name: 'LKG', academicYearId: yearAId, allowStudentLogin: false },
    });
    const cCls1 = await api(`/schools/${schoolA.id}/admin/erp/setup/classes`, {
      method: 'POST',
      token: tokenA,
      body: { name: 'Class 1', allowStudentLogin: false },
    });
    assert.equal(cNur.status, 201);
    assert.equal(cNur.json.data.academic_year_id, null);
    assert.equal(cLkg.status, 201);
    assert.equal(cLkg.json.data.academic_year_id, yearAId);
    assert.equal(cCls1.status, 201);

    // School B adds completely different classes: Kindergarten & Class 12
    const cBKg = await api(`/schools/${schoolB.id}/admin/erp/setup/classes`, {
      method: 'POST',
      token: tokenB,
      body: { name: 'Kindergarten', allowStudentLogin: false },
    });
    const cB12 = await api(`/schools/${schoolB.id}/admin/erp/setup/classes`, {
      method: 'POST',
      token: tokenB,
      body: { name: 'Class 12', allowStudentLogin: true },
    });
    assert.equal(cBKg.status, 201);
    assert.equal(cB12.status, 201);

    // Tenant isolation verification on both ERP & shared /schools endpoints
    const listA = await api(`/schools/${schoolA.id}/classes`);
    assert.equal(listA.status, 401);
    const authListA = await api(`/schools/${schoolA.id}/classes`, { token: tokenA });
    const authListB = await api(`/schools/${schoolB.id}/classes`, { token: tokenB });
    assert.deepEqual(
      authListA.json.data.map((c) => c.name),
      ['Nursery', 'LKG', 'Class 1']
    );
    assert.deepEqual(
      authListB.json.data.map((c) => c.name),
      ['Kindergarten', 'Class 12']
    );

    // Cross-school IDOR checks (School A admin cannot read/modify School B classes)
    const idorRead = await api(`/schools/${schoolB.id}/admin/erp/setup/classes`, { token: tokenA });
    assert.equal(idorRead.status, 403);
    const idorPatch = await api(
      `/schools/${schoolA.id}/admin/erp/setup/classes/${cB12.json.data.id}`,
      { method: 'PATCH', token: tokenA, body: { name: 'Tampered' } }
    );
    assert.equal(idorPatch.status, 404);

    // Rename & reorder School A classes
    const renameLkg = await api(
      `/schools/${schoolA.id}/admin/erp/setup/classes/${cLkg.json.data.id}`,
      { method: 'PATCH', token: tokenA, body: { name: 'Lower KG' } }
    );
    assert.equal(renameLkg.status, 200);
    assert.equal(renameLkg.json.data.name, 'Lower KG');

    const reorderCls = await api(`/schools/${schoolA.id}/admin/erp/setup/classes/reorder`, {
      method: 'PATCH',
      token: tokenA,
      body: { orderedIds: [cCls1.json.data.id, cNur.json.data.id, cLkg.json.data.id] },
    });
    assert.equal(reorderCls.status, 200);
    const reorderedA = await api(`/schools/${schoolA.id}/classes`, { token: tokenA });
    assert.deepEqual(
      reorderedA.json.data.map((c) => c.name),
      ['Class 1', 'Nursery', 'Lower KG']
    );

    // Custom section names (>10 chars), edit & reorder
    const s1 = await api(`/schools/${schoolA.id}/admin/erp/setup/sections`, {
      method: 'POST',
      token: tokenA,
      body: { classId: cNur.json.data.id, name: 'Commerce-A', capacity: 35 },
    });
    const s2 = await api(`/schools/${schoolA.id}/admin/erp/setup/sections`, {
      method: 'POST',
      token: tokenA,
      body: { classId: cNur.json.data.id, name: 'Computer Science', capacity: 40 },
    });
    assert.equal(s1.status, 201);
    assert.equal(s2.status, 201);
    assert.equal(s1.json.data.name, 'Commerce-A');
    assert.equal(s2.json.data.name, 'Computer Science');

    const editSec = await api(
      `/schools/${schoolA.id}/admin/erp/setup/sections/${s1.json.data.id}`,
      { method: 'PATCH', token: tokenA, body: { name: 'Blue House Senior', capacity: 42 } }
    );
    assert.equal(editSec.status, 200);
    assert.equal(editSec.json.data.name, 'Blue House Senior');
    assert.equal(editSec.json.data.capacity, 42);

    const reorderSec = await api(`/schools/${schoolA.id}/admin/erp/setup/sections/reorder`, {
      method: 'PATCH',
      token: tokenA,
      body: { classId: cNur.json.data.id, orderedIds: [s2.json.data.id, s1.json.data.id] },
    });
    assert.equal(reorderSec.status, 200);
    const secDropdown = await api(`/schools/${schoolA.id}/classes/${cNur.json.data.id}/sections`, {
      token: tokenA,
    });
    assert.deepEqual(
      secDropdown.json.data.map((s) => s.name),
      ['Computer Science', 'Blue House Senior']
    );

    // Dependency-blocked delete on class having sections (409)
    const delNurWithSec = await api(
      `/schools/${schoolA.id}/admin/erp/setup/classes/${cNur.json.data.id}`,
      { method: 'DELETE', token: tokenA }
    );
    assert.equal(delNurWithSec.status, 409);
    assert.match(delNurWithSec.json.message, /sections/i);

    // Create student enrolled in Nursery -> Computer Science
    const stuRes = await api(`/schools/${schoolA.id}/admin/erp/people/students`, {
      method: 'POST',
      token: tokenA,
      body: {
        fullName: 'Riya Sharma',
        scholarNumber: `SCH-P1-${schoolA.id}`,
        dob: '2020-06-15',
        gender: 'female',
        academicYearId: yearAId,
        classId: cNur.json.data.id,
        sectionId: s2.json.data.id,
      },
    });
    assert.equal(stuRes.status, 201);

    // Dependency-blocked delete on section with enrolled student (409)
    const delSecWithStu = await api(
      `/schools/${schoolA.id}/admin/erp/setup/sections/${s2.json.data.id}`,
      { method: 'DELETE', token: tokenA }
    );
    assert.equal(delSecWithStu.status, 409);
    assert.match(delSecWithStu.json.message, /enrollments/i);

    // Unused section deletes cleanly (200)
    const delUnusedSec = await api(
      `/schools/${schoolA.id}/admin/erp/setup/sections/${s1.json.data.id}`,
      { method: 'DELETE', token: tokenA }
    );
    assert.equal(delUnusedSec.status, 200);

    // Deactivate Lower KG -> hidden from active dropdowns, blocked on new assignment, preserved in admin list
    const deactLkg = await api(
      `/schools/${schoolA.id}/admin/erp/setup/classes/${cLkg.json.data.id}`,
      { method: 'PATCH', token: tokenA, body: { isActive: false } }
    );
    assert.equal(deactLkg.status, 200);

    const activeOnlyDropdown = await api(
      `/schools/${schoolA.id}/admin/erp/setup/classes?activeOnly=true`,
      { token: tokenA }
    );
    assert.equal(
      activeOnlyDropdown.json.data.items.some((c) => c.id === cLkg.json.data.id),
      false
    );

    const sharedDropdown = await api(`/schools/${schoolA.id}/classes`, { token: tokenA });
    assert.equal(
      sharedDropdown.json.data.some((c) => c.id === cLkg.json.data.id),
      false
    );

    const fullAdminList = await api(`/schools/${schoolA.id}/admin/erp/setup/classes`, {
      token: tokenA,
    });
    const inactiveRow = fullAdminList.json.data.items.find((c) => c.id === cLkg.json.data.id);
    assert.equal(inactiveRow.is_active, false);

    // Deactivate Computer Science section -> hidden from active section dropdowns, historical student enrollment intact
    const deactSec = await api(
      `/schools/${schoolA.id}/admin/erp/setup/sections/${s2.json.data.id}`,
      { method: 'PATCH', token: tokenA, body: { isActive: false } }
    );
    assert.equal(deactSec.status, 200);

    const activeSecAfterDeact = await api(
      `/schools/${schoolA.id}/classes/${cNur.json.data.id}/sections`,
      { token: tokenA }
    );
    assert.equal(activeSecAfterDeact.json.data.length, 0);

    // Historical student still resolves Nursery & Computer Science cleanly
    const stuHistory = await api(`/schools/${schoolA.id}/admin/students`, { token: tokenA });
    const stuRow = stuHistory.json.data.find((r) => r.scholar_number === `SCH-P1-${schoolA.id}`);
    assert.equal(stuRow.class_name, 'Nursery');
    assert.equal(stuRow.section_name, 'Computer Science');

    // Attempt to enroll a NEW student into inactive class Lower KG -> blocked (400)
    const secLkg = await api(`/schools/${schoolA.id}/admin/erp/setup/sections`, {
      method: 'POST',
      token: tokenA,
      body: { classId: cLkg.json.data.id, name: 'A' },
    });
    const newStuInactive = await api(`/schools/${schoolA.id}/admin/erp/people/students`, {
      method: 'POST',
      token: tokenA,
      body: {
        fullName: 'Blocked Student',
        scholarNumber: `SCH-BLK-${schoolA.id}`,
        dob: '2020-05-05',
        gender: 'male',
        academicYearId: yearAId,
        classId: cLkg.json.data.id,
        sectionId: secLkg.json.data.id,
      },
    });
    assert.equal(newStuInactive.status, 400);
  });
});
