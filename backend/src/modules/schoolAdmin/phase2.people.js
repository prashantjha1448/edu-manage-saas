import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { createCloudinaryUploadSignature, isCloudinaryConfigured } from '../../utils/cloudinary.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import { normalizeEmail, normalizePhone } from '../../utils/identifier.js';
import { assertSchoolSeatLimitTx } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import {
  assertClassAndSectionInSchool,
  assertInSchool,
  paginatedResponse,
  parseListQuery,
  writeAdminAudit,
} from './shared.js';

const router = Router({ mergeParams: true });
router.use(
  requireAnyPermission(
    'people.view',
    'people.create',
    'people.edit',
    'people.delete',
    'people.manage'
  )
);

const createStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  scholarNumber: z.string().trim().min(2).max(30),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  gender: z.enum(['male', 'female', 'other']).default('other'),
  admissionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
  classId: z.coerce.number().int().positive().optional(),
  sectionId: z.coerce.number().int().positive().optional(),
  rollNumber: z.coerce.number().int().positive().optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().trim().optional().or(z.literal('')),
  photoUrl: z.string().max(500).optional().or(z.literal('')),
  photoPublicId: z.string().max(500).optional().or(z.literal('')),
  parentName: z.string().trim().optional(),
  parentPhone: z.string().trim().optional(),
  parentEmail: z.string().trim().email().optional().or(z.literal('')),
  relationship: z.enum(['father', 'mother', 'guardian']).default('guardian'),
});

const createTeacherSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: z.string().trim().optional().or(z.literal('')),
  employeeCode: z.string().trim().min(2).max(30),
  qualification: z.string().trim().max(100).optional(),
  specialization: z.string().trim().max(100).optional(),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  photoUrl: z.string().max(500).optional().or(z.literal('')),
  photoPublicId: z.string().max(500).optional().or(z.literal('')),
});

const createStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  staffType: z.enum(['guard', 'driver', 'clerk', 'peon', 'other']),
  employeeCode: z.string().trim().min(2).max(30),
  phone: z.string().trim().optional().or(z.literal('')),
  email: z.string().trim().email().optional().or(z.literal('')),
  licenseNumber: z.string().trim().max(50).optional(),
  photoUrl: z.string().max(500).optional().or(z.literal('')),
  photoPublicId: z.string().max(500).optional().or(z.literal('')),
  createLogin: z.boolean().optional().default(true),
});

const createParentSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().trim().min(10),
  occupation: z.string().trim().max(80).optional(),
});

const linkParentStudentSchema = z.object({
  parentId: z.coerce.number().int().positive(),
  studentId: z.coerce.number().int().positive(),
  relationship: z.enum(['father', 'mother', 'guardian']).default('guardian'),
  isPrimaryContact: z.boolean().default(true),
  canPickup: z.boolean().default(true),
});

const bulkImportSchema = z.object({
  entityType: z.enum(['student', 'teacher', 'staff']),
  csvText: z.string().trim().min(5).max(200000),
});

const generateTempPassword = () => `Chh@${crypto.randomBytes(4).toString('hex')}`;

const upsertGlobalUserTx = async (client, { name, email, phone, tempPassword }) => {
  const normEmail = email ? normalizeEmail(email) : null;
  const normPhone = phone ? normalizePhone(phone) : null;
  if (!normEmail && !normPhone) {
    throw new ApiError(400, 'Either email or phone is required to create a login account');
  }
  const existing = await client.query(
    `SELECT * FROM users
     WHERE ($1::text IS NOT NULL AND LOWER(email) = $1)
        OR ($2::text IS NOT NULL AND phone = $2)
     LIMIT 1`,
    [normEmail, normPhone]
  );
  if (existing.rows[0]) {
    return { user: existing.rows[0], created: false, temporaryPassword: null };
  }
  const password = tempPassword || generateTempPassword();
  const hash = await bcrypt.hash(password, 10);
  const { rows } = await client.query(
    `INSERT INTO users (name, email, phone, password_hash, is_active, must_change_password)
     VALUES ($1, $2, $3, $4, TRUE, TRUE) RETURNING *`,
    [name.trim(), normEmail, normPhone, hash]
  );
  return { user: rows[0], created: true, temporaryPassword: password };
};

const ensureRoleTx = async (client, { userId, schoolId, role }) => {
  await client.query(
    `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
     VALUES ($1, $2, $3, TRUE)
     ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
    [userId, schoolId, role]
  );
};

const uploadSignLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  prefix: 'rl:upload-sign',
  keyScope: 'tenant-user',
  message: 'Too many upload signature requests. Please slow down.',
});

// ── Cloudinary Upload Signature for People Photos ──
router.post('/media/sign-upload', uploadSignLimiter, async (req, res) => {
  const folder = ['avatars', 'students', 'documents'].includes(req.body?.folder)
    ? req.body.folder
    : 'students';
  if (!isCloudinaryConfigured()) {
    return res.json({
      success: true,
      data: { configured: false, message: 'Cloudinary not configured; direct image URL can be saved.' },
    });
  }
  const sig = createCloudinaryUploadSignature({ schoolId: req.schoolId, folder });
  res.json({ success: true, data: { configured: true, ...sig } });
});

// ── Students CRUD + Photo + Enroll ──
router.post('/students', async (req, res) => {
  const body = createStudentSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertSchoolSeatLimitTx(client, { schoolId: req.schoolId, seatType: 'student' });

    let userId = null;
    let tempPassword = null;
    if (body.email || body.phone) {
      const uRes = await upsertGlobalUserTx(client, {
        name: body.fullName,
        email: body.email || null,
        phone: body.phone || null,
      });
      userId = uRes.user.id;
      tempPassword = uRes.temporaryPassword;
      await ensureRoleTx(client, { userId, schoolId: req.schoolId, role: 'student' });
    }

    const { rows } = await client.query(
      `INSERT INTO students (school_id, user_id, scholar_number, full_name, dob, gender, admission_date, photo_url, photo_public_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::date, CURRENT_DATE), $8, $9, 'active')
       RETURNING *`,
      [
        req.schoolId,
        userId,
        body.scholarNumber,
        body.fullName,
        body.dob,
        body.gender,
        body.admissionDate || null,
        body.photoUrl || null,
        body.photoPublicId || null,
      ]
    );
    const student = rows[0];

    if (body.academicYearId && body.classId && body.sectionId) {
      await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year', client);
      await assertClassAndSectionInSchool(
        {
          schoolId: req.schoolId,
          classId: body.classId,
          sectionId: body.sectionId,
          requireActive: true,
        },
        client
      );
      await client.query(
        `INSERT INTO enrollments (school_id, student_id, academic_year_id, class_id, section_id, roll_number, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'active')`,
        [req.schoolId, student.id, body.academicYearId, body.classId, body.sectionId, body.rollNumber ?? null]
      );
    }

    if (body.parentPhone || body.parentEmail) {
      const pUserRes = await upsertGlobalUserTx(client, {
        name: body.parentName || `Parent of ${body.fullName}`,
        email: body.parentEmail || null,
        phone: body.parentPhone || null,
      });
      await ensureRoleTx(client, { userId: pUserRes.user.id, schoolId: req.schoolId, role: 'parent' });
      const pRow = await client.query(
        `INSERT INTO parents (user_id)
         VALUES ($1)
         ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
         RETURNING id`,
        [pUserRes.user.id]
      );
      await client.query(
        `INSERT INTO parent_student_relationships (parent_id, student_id, relationship, is_primary_contact, can_pickup)
         VALUES ($1, $2, $3, TRUE, TRUE)
         ON CONFLICT (parent_id, student_id) DO NOTHING`,
        [pRow.rows[0].id, student.id, body.relationship]
      );
    }

    await writeAdminAudit({ req, entityType: 'student', entityId: student.id, action: 'create', metadata: { scholarNumber: body.scholarNumber } }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { student, temporaryPassword: tempPassword } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Teachers CRUD + Deactivate ──
router.post('/teachers', async (req, res) => {
  const body = createTeacherSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertSchoolSeatLimitTx(client, { schoolId: req.schoolId, seatType: 'teacher' });
    const uRes = await upsertGlobalUserTx(client, {
      name: body.fullName,
      email: body.email,
      phone: body.phone || null,
    });
    await ensureRoleTx(client, { userId: uRes.user.id, schoolId: req.schoolId, role: 'teacher' });
    const { rows } = await client.query(
      `INSERT INTO teachers (school_id, user_id, employee_code, qualification, specialization, joining_date, photo_url, photo_public_id, status)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6::date, CURRENT_DATE), $7, $8, 'active')
       RETURNING *`,
      [req.schoolId, uRes.user.id, body.employeeCode, body.qualification ?? null, body.specialization ?? null, body.joiningDate ?? null, body.photoUrl || null, body.photoPublicId || null]
    );
    await writeAdminAudit({ req, entityType: 'teacher', entityId: rows[0].id, action: 'create', metadata: { employeeCode: body.employeeCode } }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { teacher: rows[0], temporaryPassword: uRes.temporaryPassword } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Staff (Guard, Driver, Clerk, Peon, Other) ──
router.post('/staff', async (req, res) => {
  const body = createStaffSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let userId = null;
    let tempPassword = null;
    if (body.createLogin && (body.email || body.phone)) {
      const uRes = await upsertGlobalUserTx(client, {
        name: body.fullName,
        email: body.email || null,
        phone: body.phone || null,
      });
      userId = uRes.user.id;
      tempPassword = uRes.temporaryPassword;
      if (['guard', 'driver'].includes(body.staffType)) {
        await ensureRoleTx(client, { userId, schoolId: req.schoolId, role: body.staffType });
      }
    }
    const { rows } = await client.query(
      `INSERT INTO staff (school_id, user_id, full_name, staff_type, employee_code, phone, license_number, photo_url, photo_public_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active') RETURNING *`,
      [req.schoolId, userId, body.fullName, body.staffType, body.employeeCode, body.phone ? normalizePhone(body.phone) : null, body.licenseNumber ?? null, body.photoUrl || null, body.photoPublicId || null]
    );
    await writeAdminAudit({ req, entityType: 'staff', entityId: rows[0].id, action: 'create', metadata: { staffType: body.staffType, employeeCode: body.employeeCode } }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { staff: rows[0], temporaryPassword: tempPassword } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Parents Directory & Sibling Linking ──
router.get('/parents', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = `WHERE usr.school_id = $1 AND usr.role = 'parent' AND usr.is_active = TRUE`;
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (u.name ILIKE $${params.length} OR COALESCE(u.email, '') ILIKE $${params.length} OR COALESCE(u.phone, '') ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(
      `SELECT COUNT(DISTINCT p.id)::int AS total
       FROM parents p
       JOIN users u ON u.id = p.user_id
       JOIN user_school_roles usr ON usr.user_id = u.id
       ${where}`,
      params
    ),
    pool.query(
      `SELECT p.id, p.user_id, u.name AS full_name, p.occupation, u.email, u.phone, u.is_active,
              COALESCE(
                json_agg(
                  json_build_object('studentId', s.id, 'fullName', s.full_name, 'scholarNumber', s.scholar_number, 'relationship', psr.relationship)
                ) FILTER (WHERE s.id IS NOT NULL),
                '[]'::json
              ) AS children
       FROM parents p
       JOIN users u ON u.id = p.user_id
       JOIN user_school_roles usr ON usr.user_id = u.id
       LEFT JOIN parent_student_relationships psr ON psr.parent_id = p.id
       LEFT JOIN students s ON s.id = psr.student_id AND s.school_id = $1
       ${where}
       GROUP BY p.id, u.name, u.email, u.phone, u.is_active
       ORDER BY p.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/parents', async (req, res) => {
  const body = createParentSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const uRes = await upsertGlobalUserTx(client, {
      name: body.fullName,
      email: body.email || null,
      phone: body.phone,
    });
    await ensureRoleTx(client, { userId: uRes.user.id, schoolId: req.schoolId, role: 'parent' });
    const { rows } = await client.query(
      `INSERT INTO parents (user_id, occupation)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET occupation = COALESCE(EXCLUDED.occupation, parents.occupation)
       RETURNING *`,
      [uRes.user.id, body.occupation ?? null]
    );
    await writeAdminAudit({ req, entityType: 'parent', entityId: rows[0].id, action: 'create', metadata: { phone: body.phone } }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { parent: { ...rows[0], full_name: uRes.user.name }, temporaryPassword: uRes.temporaryPassword } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.post('/parents/link-student', async (req, res) => {
  const body = linkParentStudentSchema.parse(req.body);
  const parentCheck = await pool.query(
    `SELECT p.id FROM parents p
     JOIN user_school_roles usr ON usr.user_id = p.user_id
     WHERE p.id = $1 AND usr.school_id = $2 AND usr.role = 'parent' LIMIT 1`,
    [body.parentId, req.schoolId]
  );
  if (!parentCheck.rows[0]) throw new ApiError(404, 'Parent not found in this school');
  await assertInSchool('students', body.studentId, req.schoolId, 'Student');
  const { rows } = await pool.query(
    `INSERT INTO parent_student_relationships (parent_id, student_id, relationship, is_primary_contact, can_pickup)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (parent_id, student_id) DO UPDATE
       SET relationship = EXCLUDED.relationship, is_primary_contact = EXCLUDED.is_primary_contact, can_pickup = EXCLUDED.can_pickup
     RETURNING *`,
    [body.parentId, body.studentId, body.relationship, body.isPrimaryContact, body.canPickup]
  );
  await writeAdminAudit({ req, entityType: 'parent_student', entityId: body.studentId, action: 'link', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.delete('/parents/:parentId/students/:studentId', async (req, res) => {
  const parentId = Number(req.params.parentId);
  const studentId = Number(req.params.studentId);
  await assertInSchool('students', studentId, req.schoolId, 'Student');
  await pool.query(
    `DELETE FROM parent_student_relationships WHERE parent_id = $1 AND student_id = $2`,
    [parentId, studentId]
  );
  await writeAdminAudit({ req, entityType: 'parent_student', entityId: studentId, action: 'unlink', metadata: { parentId, studentId } });
  res.json({ success: true, message: 'Parent-student link removed' });
});

// ── Credential Generate / Reset & Multi-Role View ──
router.post('/users/:userId/reset-credential', async (req, res) => {
  const userId = Number(req.params.userId);
  const membership = await pool.query(
    `SELECT 1 FROM user_school_roles WHERE school_id = $1 AND user_id = $2 LIMIT 1`,
    [req.schoolId, userId]
  );
  if (!membership.rows[0]) {
    throw new ApiError(404, 'User does not belong to this school');
  }
  const temporaryPassword = generateTempPassword();
  const hash = await bcrypt.hash(temporaryPassword, 10);
  const { rows } = await pool.query(
    `UPDATE users SET password_hash = $2, must_change_password = TRUE, is_active = TRUE
     WHERE id = $1 RETURNING id, name, email, phone`,
    [userId, hash]
  );
  await writeAdminAudit({ req, entityType: 'user_credential', entityId: userId, action: 'reset_temporary_password' });
  res.json({ success: true, data: { user: rows[0], temporaryPassword } });
});

router.get('/members', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE usr.school_id = $1';
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (u.name ILIKE $${params.length} OR COALESCE(u.email, '') ILIKE $${params.length} OR COALESCE(u.phone, '') ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(DISTINCT u.id)::int AS total FROM user_school_roles usr JOIN users u ON u.id = usr.user_id ${where}`, params),
    pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.is_active,
              json_agg(json_build_object('role', usr.role, 'isActive', usr.is_active) ORDER BY usr.role) AS roles
       FROM user_school_roles usr
       JOIN users u ON u.id = usr.user_id
       ${where}
       GROUP BY u.id
       ORDER BY u.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

// ── Bulk CSV/TSV Import ──
router.post('/bulk-import', async (req, res) => {
  const { entityType, csvText } = bulkImportSchema.parse(req.body);
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) {
    throw new ApiError(400, 'CSV must contain a header row and at least one data row');
  }
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());
  const created = [];
  const errors = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(sep).map((c) => c.trim());
    const rowObj = Object.fromEntries(headers.map((h, idx) => [h, cols[idx] ?? '']));
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (entityType === 'student') {
        await assertSchoolSeatLimitTx(client, { schoolId: req.schoolId, seatType: 'student' });
        const scholarNumber = rowObj.scholar_number || rowObj.scholarnumber;
        const fullName = rowObj.full_name || rowObj.fullname || rowObj.name;
        const dob = rowObj.dob;
        if (!scholarNumber || !fullName || !/^\d{4}-\d{2}-\d{2}$/.test(dob || '')) {
          throw new Error('scholar_number, full_name, and YYYY-MM-DD dob are required');
        }
        const { rows } = await client.query(
          `INSERT INTO students (school_id, scholar_number, full_name, dob, gender, status)
           VALUES ($1, $2, $3, $4, $5, 'active') RETURNING id, scholar_number`,
          [req.schoolId, scholarNumber, fullName, dob, ['male', 'female', 'other'].includes(rowObj.gender) ? rowObj.gender : 'other']
        );
        created.push({ row: i + 1, id: rows[0].id, code: rows[0].scholar_number });
      } else if (entityType === 'teacher') {
        await assertSchoolSeatLimitTx(client, { schoolId: req.schoolId, seatType: 'teacher' });
        const fullName = rowObj.full_name || rowObj.name;
        const email = rowObj.email;
        const code = rowObj.employee_code || rowObj.employeecode;
        if (!fullName || !email || !code) throw new Error('full_name, email, and employee_code are required');
        const uRes = await upsertGlobalUserTx(client, { name: fullName, email, phone: rowObj.phone || null });
        await ensureRoleTx(client, { userId: uRes.user.id, schoolId: req.schoolId, role: 'teacher' });
        const { rows } = await client.query(
          `INSERT INTO teachers (school_id, user_id, employee_code, qualification, specialization, status)
           VALUES ($1, $2, $3, $4, $5, 'active') RETURNING id, employee_code`,
          [req.schoolId, uRes.user.id, code, rowObj.qualification || null, rowObj.specialization || null]
        );
        created.push({ row: i + 1, id: rows[0].id, code: rows[0].employee_code });
      } else {
        const fullName = rowObj.full_name || rowObj.name;
        const staffType = ['guard', 'driver', 'clerk', 'peon', 'other'].includes(rowObj.staff_type) ? rowObj.staff_type : 'other';
        const code = rowObj.employee_code || rowObj.employeecode;
        if (!fullName || !code) throw new Error('full_name and employee_code are required');
        const { rows } = await client.query(
          `INSERT INTO staff (school_id, full_name, staff_type, employee_code, phone, status)
           VALUES ($1, $2, $3, $4, $5, 'active') RETURNING id, employee_code`,
          [req.schoolId, fullName, staffType, code, rowObj.phone ? normalizePhone(rowObj.phone) : null]
        );
        created.push({ row: i + 1, id: rows[0].id, code: rows[0].employee_code });
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      errors.push({ row: i + 1, message: err.message });
    } finally {
      client.release();
    }
  }

  await writeAdminAudit({
    req,
    entityType: `bulk_import_${entityType}`,
    entityId: req.schoolId,
    action: 'import',
    metadata: { importedCount: created.length, errorCount: errors.length },
  });

  res.status(200).json({
    success: true,
    data: { importedCount: created.length, errorCount: errors.length, created, errors },
  });
});

export default router;
