import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { cacheKeys, invalidateCache } from '../../utils/cache.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import {
  assertClassAndSectionInSchool,
  assertInSchool,
  collectDependencies,
  normalizeSectionName,
  paginatedResponse,
  parseListQuery,
  writeAdminAudit,
} from './shared.js';

const router = Router({ mergeParams: true });

const CLASS_DEPENDENCY_CHECKS = [
  { table: 'sections', column: 'class_id', label: 'sections' },
  { table: 'enrollments', column: 'class_id', label: 'student enrollments (active or historical)' },
  { table: 'class_subjects', column: 'class_id', label: 'subject mappings' },
  { table: 'timetables', column: 'class_id', label: 'timetable entries' },
  { table: 'homework', column: 'class_id', label: 'homework assignments' },
  { table: 'class_tests', column: 'class_id', label: 'class tests' },
  { table: 'projects', column: 'class_id', label: 'projects' },
  { table: 'fee_structures', column: 'class_id', label: 'fee structures' },
  { table: 'exam_schedules', column: 'class_id', label: 'exam schedules' },
  { table: 'admission_enquiries', column: 'desired_class_id', label: 'admission enquiries' },
  { table: 'student_transfer_certificates', column: 'last_class_id', label: 'transfer certificates' },
];

const SECTION_DEPENDENCY_CHECKS = [
  { table: 'enrollments', column: 'section_id', label: 'student enrollments (active or historical)' },
  { table: 'class_subjects', column: 'section_id', label: 'subject mappings' },
  { table: 'timetables', column: 'section_id', label: 'timetable entries' },
  { table: 'homework', column: 'section_id', label: 'homework assignments' },
  { table: 'class_tests', column: 'section_id', label: 'class tests' },
  { table: 'projects', column: 'section_id', label: 'projects' },
];

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const academicYearSchema = z.object({
  name: z.string().trim().min(2).max(20),
  startDate: dateStr,
  endDate: dateStr,
  isCurrent: z.boolean().optional().default(false),
  status: z.enum(['active', 'closed']).optional().default('active'),
});

const classSchema = z.object({
  name: z.string().trim().min(1).max(50),
  displayOrder: z.coerce.number().int().min(0).max(500).optional(),
  allowStudentLogin: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
});

const reorderClassesSchema = z.object({
  orderedIds: z.array(z.coerce.number().int().positive()).min(1).max(200),
});

const sectionSchema = z.object({
  classId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(50),
  capacity: z.coerce.number().int().positive().nullable().optional(),
  classTeacherId: z.coerce.number().int().positive().nullable().optional(),
  displayOrder: z.coerce.number().int().min(0).max(500).optional(),
  isActive: z.boolean().optional().default(true),
});

const reorderSectionsSchema = z.object({
  classId: z.coerce.number().int().positive(),
  orderedIds: z.array(z.coerce.number().int().positive()).min(1).max(200),
});

const subjectSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().max(20).nullable().optional(),
});

const mappingSchema = z.object({
  academicYearId: z.coerce.number().int().positive(),
  classId: z.coerce.number().int().positive(),
  sectionId: z.coerce.number().int().positive().nullable().optional(),
  subjectId: z.coerce.number().int().positive(),
  teacherId: z.coerce.number().int().positive().nullable().optional(),
});

const gradingScaleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(255).nullable().optional(),
  isDefault: z.boolean().optional().default(false),
  bands: z
    .array(
      z.object({
        minPercentage: z.coerce.number().min(0).max(100),
        maxPercentage: z.coerce.number().min(0).max(100),
        gradeLabel: z.string().trim().min(1).max(16),
        gradePoint: z.coerce.number().min(0).max(10).nullable().optional(),
        remarks: z.string().trim().max(80).nullable().optional(),
      })
    )
    .min(1),
});

const holidaySchema = z.object({
  academicYearId: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(150),
  holidayType: z.enum(['public', 'school', 'vacation', 'restricted']).default('public'),
  startDate: dateStr,
  endDate: dateStr,
  description: z.string().trim().max(500).nullable().optional(),
});

const workingDaysSchema = z.object({
  workingDays: z.array(z.coerce.number().int().min(1).max(7)).min(1).max(7),
});

router.use(
  requireAnyPermission(
    'academics.view',
    'academics.create',
    'academics.edit',
    'academics.delete',
    'academics.manage'
  )
);

// ── Academic Years ──
router.get('/academic-years', async (req, res) => {
  const { page, limit, offset, search, sortCol, sortDir } = parseListQuery(req.query, {
    allowedSortMap: { id: 'id', name: 'name', startDate: 'start_date', isCurrent: 'is_current' },
    defaultSort: 'startDate',
  });
  const params = [req.schoolId];
  let where = 'WHERE school_id = $1';
  if (search) {
    params.push(`%${search}%`);
    where += ` AND name ILIKE $${params.length}`;
  }
  if (req.query.status && ['active', 'closed'].includes(String(req.query.status))) {
    params.push(String(req.query.status));
    where += ` AND status = $${params.length}`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM academic_years ${where}`, params),
    pool.query(
      `SELECT id, school_id, name, start_date, end_date, is_current, status, created_at
       FROM academic_years ${where}
       ORDER BY is_current DESC, ${sortCol} ${sortDir}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/academic-years', async (req, res) => {
  const body = academicYearSchema.parse(req.body);
  if (body.endDate <= body.startDate) {
    throw new ApiError(400, 'endDate must be after startDate');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (body.isCurrent) {
      await client.query('UPDATE academic_years SET is_current = FALSE WHERE school_id = $1', [req.schoolId]);
    }
    const { rows } = await client.query(
      `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current, status, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
       RETURNING *`,
      [req.schoolId, body.name, body.startDate, body.endDate, body.isCurrent, body.status, req.user?.id ?? null]
    );
    await writeAdminAudit({
      req,
      entityType: 'academic_year',
      entityId: rows[0].id,
      action: 'create',
      metadata: body,
    }, client);
    await client.query('COMMIT');
    await invalidateCache(cacheKeys.schoolAcademicYears(req.schoolId));
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.patch('/academic-years/:yearId', async (req, res) => {
  const yearId = Number(req.params.yearId);
  await assertInSchool('academic_years', yearId, req.schoolId, 'Academic year');
  const body = academicYearSchema.partial().parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (body.isCurrent) {
      await client.query('UPDATE academic_years SET is_current = FALSE WHERE school_id = $1', [req.schoolId]);
    }
    const nextStatus = body.isCurrent ? 'active' : body.status;
    const { rows } = await client.query(
      `UPDATE academic_years
       SET name = COALESCE($3, name),
           start_date = COALESCE($4, start_date),
           end_date = COALESCE($5, end_date),
           is_current = COALESCE($6, is_current),
           status = COALESCE($7, status),
           updated_by = COALESCE($8, updated_by),
           updated_at = NOW()
       WHERE id = $1 AND school_id = $2
       RETURNING *`,
      [yearId, req.schoolId, body.name ?? null, body.startDate ?? null, body.endDate ?? null, body.isCurrent ?? null, nextStatus ?? null, req.user?.id ?? null]
    );
    await writeAdminAudit({ req, entityType: 'academic_year', entityId: yearId, action: 'update', metadata: body }, client);
    await client.query('COMMIT');
    await invalidateCache(cacheKeys.schoolAcademicYears(req.schoolId));
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Classes ──
router.get('/classes', async (req, res) => {
  const { page, limit, offset, search, sortCol, sortDir } = parseListQuery(req.query, {
    allowedSortMap: { id: 'c.id', name: 'c.name', displayOrder: 'c.display_order', isActive: 'c.is_active' },
    defaultSort: 'displayOrder',
    defaultDir: 'ASC',
  });
  const params = [req.schoolId];
  let where = 'WHERE c.school_id = $1';
  if (search) {
    params.push(`%${search}%`);
    where += ` AND c.name ILIKE $${params.length}`;
  }
  if (req.query.activeOnly === 'true' || req.query.activeOnly === '1' || req.query.status === 'active') {
    where += ' AND c.is_active = TRUE';
  } else if (req.query.status === 'inactive') {
    where += ' AND c.is_active = FALSE';
  }
  if (req.query.academicYearId) {
    params.push(Number(req.query.academicYearId));
    where += ` AND (c.academic_year_id = $${params.length} OR c.academic_year_id IS NULL)`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM classes c ${where}`, params),
    pool.query(
      `SELECT c.id, c.school_id, c.academic_year_id, ay.name AS academic_year_name,
              c.name, c.display_order, c.allow_student_login, c.is_active,
              c.created_at, c.updated_at,
              (SELECT COUNT(*)::int FROM sections s WHERE s.class_id = c.id) AS section_count,
              (SELECT COUNT(*)::int FROM sections s WHERE s.class_id = c.id AND s.is_active = TRUE) AS active_section_count,
              (SELECT COUNT(*)::int FROM enrollments e WHERE e.class_id = c.id AND e.status = 'active') AS student_count
       FROM classes c
       LEFT JOIN academic_years ay ON ay.id = c.academic_year_id
       ${where}
       ORDER BY ${sortCol} ${sortDir}, c.name ASC, c.id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/classes', async (req, res) => {
  const body = classSchema.parse(req.body);
  if (body.academicYearId) {
    await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year');
  }

  const dup = await pool.query(
    `SELECT id FROM classes
     WHERE school_id = $1 AND LOWER(name) = LOWER($2)
     LIMIT 1`,
    [req.schoolId, body.name]
  );
  if (dup.rows[0]) {
    throw new ApiError(409, `Class "${body.name}" already exists in this school`);
  }

  let displayOrder = body.displayOrder;
  if (displayOrder === undefined || displayOrder === null) {
    const maxRes = await pool.query(
      `SELECT COALESCE(MAX(display_order), 0)::int + 1 AS next_order FROM classes WHERE school_id = $1`,
      [req.schoolId]
    );
    displayOrder = maxRes.rows[0].next_order;
  }

  const { rows } = await pool.query(
    `INSERT INTO classes (
       school_id, academic_year_id, name, display_order, allow_student_login, is_active, created_by, updated_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING *`,
    [
      req.schoolId,
      body.academicYearId ?? null,
      body.name,
      displayOrder,
      body.allowStudentLogin,
      body.isActive,
      req.user?.id ?? null,
    ]
  );
  await writeAdminAudit({ req, entityType: 'class', entityId: rows[0].id, action: 'create', metadata: body });
  await invalidateCache(cacheKeys.schoolClasses(req.schoolId));
  res.status(201).json({ success: true, data: rows[0] });
});

router.patch('/classes/reorder', async (req, res) => {
  const body = reorderClassesSchema.parse(req.body);
  const uniqueIds = [...new Set(body.orderedIds)];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ownRes = await client.query(
      `SELECT id FROM classes WHERE school_id = $1 AND id = ANY($2::int[])`,
      [req.schoolId, uniqueIds]
    );
    if (ownRes.rows.length !== uniqueIds.length) {
      throw new ApiError(404, 'One or more classes do not belong to this school');
    }

    for (let i = 0; i < uniqueIds.length; i += 1) {
      await client.query(
        `UPDATE classes SET display_order = $3, updated_by = $4, updated_at = NOW()
         WHERE id = $1 AND school_id = $2`,
        [uniqueIds[i], req.schoolId, i + 1, req.user?.id ?? null]
      );
    }

    await writeAdminAudit(
      { req, entityType: 'class', entityId: uniqueIds[0], action: 'reorder', metadata: { orderedIds: uniqueIds } },
      client
    );
    await client.query('COMMIT');
    await invalidateCache(cacheKeys.schoolClasses(req.schoolId));
    const { rows } = await pool.query(
      `SELECT id, name, display_order, is_active FROM classes WHERE school_id = $1 ORDER BY display_order ASC, name ASC, id ASC`,
      [req.schoolId]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.patch('/classes/:classId', async (req, res) => {
  const classId = Number(req.params.classId);
  const existing = await assertInSchool('classes', classId, req.schoolId, 'Class');
  const body = classSchema.partial().parse(req.body);

  if (Object.hasOwn(body, 'academicYearId') && body.academicYearId !== null) {
    await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year');
  }
  if (body.name && body.name.toLowerCase() !== existing.name.toLowerCase()) {
    const dup = await pool.query(
      `SELECT id FROM classes WHERE school_id = $1 AND LOWER(name) = LOWER($2) AND id <> $3 LIMIT 1`,
      [req.schoolId, body.name, classId]
    );
    if (dup.rows[0]) {
      throw new ApiError(409, `Class "${body.name}" already exists in this school`);
    }
  }

  const { rows } = await pool.query(
    `UPDATE classes
     SET name = COALESCE($3, name),
         display_order = COALESCE($4, display_order),
         allow_student_login = COALESCE($5, allow_student_login),
         is_active = COALESCE($6, is_active),
         academic_year_id = CASE WHEN $7::boolean THEN $8 ELSE academic_year_id END,
         updated_by = COALESCE($9, updated_by),
         updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [
      classId,
      req.schoolId,
      body.name ?? null,
      body.displayOrder ?? null,
      body.allowStudentLogin ?? null,
      body.isActive ?? null,
      Object.hasOwn(body, 'academicYearId'),
      body.academicYearId ?? null,
      req.user?.id ?? null,
    ]
  );
  await writeAdminAudit({
    req,
    entityType: 'class',
    entityId: classId,
    action: 'update',
    metadata: { before: { name: existing.name, is_active: existing.is_active }, changes: body },
  });
  await invalidateCache(cacheKeys.schoolClasses(req.schoolId));
  res.json({ success: true, data: rows[0] });
});

router.delete('/classes/:classId', async (req, res) => {
  const classId = Number(req.params.classId);
  const cls = await assertInSchool('classes', classId, req.schoolId, 'Class');
  const depsFound = await collectDependencies(pool, req.schoolId, classId, CLASS_DEPENDENCY_CHECKS);
  if (depsFound.length > 0) {
    throw new ApiError(
      409,
      `Cannot delete class "${cls.name}" because it has linked ${depsFound.join(', ')}. Deactivate it instead to preserve historical records.`
    );
  }
  await pool.query('DELETE FROM classes WHERE id = $1 AND school_id = $2', [classId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'class', entityId: classId, action: 'delete', metadata: { name: cls.name } });
  await invalidateCache(cacheKeys.schoolClasses(req.schoolId));
  res.json({ success: true, message: 'Class deleted' });
});

// ── Sections (with Class Teacher Assignment) ──
router.get('/sections', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE s.school_id = $1';
  if (req.query.classId) {
    params.push(Number(req.query.classId));
    where += ` AND s.class_id = $${params.length}`;
  }
  if (req.query.activeOnly === 'true' || req.query.activeOnly === '1' || req.query.status === 'active') {
    where += ' AND s.is_active = TRUE AND c.is_active = TRUE';
  } else if (req.query.status === 'inactive') {
    where += ' AND s.is_active = FALSE';
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (s.name ILIKE $${params.length} OR c.name ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM sections s JOIN classes c ON c.id = s.class_id ${where}`, params),
    pool.query(
      `SELECT s.id, s.class_id, c.name AS class_name, c.is_active AS class_is_active,
              s.name, s.display_order, s.capacity, s.is_active,
              s.class_teacher_id, u.name AS class_teacher_name,
              s.created_at, s.updated_at,
              (SELECT COUNT(*)::int FROM enrollments e WHERE e.section_id = s.id AND e.status = 'active') AS student_count
       FROM sections s
       JOIN classes c ON c.id = s.class_id
       LEFT JOIN teachers t ON t.id = s.class_teacher_id
       LEFT JOIN users u ON u.id = t.user_id
       ${where}
       ORDER BY c.display_order ASC, s.display_order ASC, s.name ASC, s.id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/sections', async (req, res) => {
  const body = sectionSchema.parse(req.body);
  await assertInSchool('classes', body.classId, req.schoolId, 'Class');
  if (body.classTeacherId) {
    await assertInSchool('teachers', body.classTeacherId, req.schoolId, 'Teacher');
  }
  const normalizedName = normalizeSectionName(body.name);
  const dup = await pool.query(
    `SELECT id FROM sections WHERE school_id = $1 AND class_id = $2 AND LOWER(name) = LOWER($3) LIMIT 1`,
    [req.schoolId, body.classId, normalizedName]
  );
  if (dup.rows[0]) {
    throw new ApiError(409, `Section "${normalizedName}" already exists for this class`);
  }

  let displayOrder = body.displayOrder;
  if (displayOrder === undefined || displayOrder === null) {
    const maxRes = await pool.query(
      `SELECT COALESCE(MAX(display_order), 0)::int + 1 AS next_order FROM sections WHERE school_id = $1 AND class_id = $2`,
      [req.schoolId, body.classId]
    );
    displayOrder = maxRes.rows[0].next_order;
  }

  const { rows } = await pool.query(
    `INSERT INTO sections (
       school_id, class_id, name, capacity, class_teacher_id, display_order, is_active, created_by, updated_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING *`,
    [
      req.schoolId,
      body.classId,
      normalizedName,
      body.capacity ?? null,
      body.classTeacherId ?? null,
      displayOrder,
      body.isActive,
      req.user?.id ?? null,
    ]
  );
  await writeAdminAudit({
    req,
    entityType: 'section',
    entityId: rows[0].id,
    action: 'create',
    metadata: { ...body, name: normalizedName },
  });
  res.status(201).json({ success: true, data: rows[0] });
});

router.patch('/sections/reorder', async (req, res) => {
  const body = reorderSectionsSchema.parse(req.body);
  await assertInSchool('classes', body.classId, req.schoolId, 'Class');
  const uniqueIds = [...new Set(body.orderedIds)];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ownRes = await client.query(
      `SELECT id FROM sections WHERE school_id = $1 AND class_id = $2 AND id = ANY($3::int[])`,
      [req.schoolId, body.classId, uniqueIds]
    );
    if (ownRes.rows.length !== uniqueIds.length) {
      throw new ApiError(404, 'One or more sections do not belong to the specified class in this school');
    }

    for (let i = 0; i < uniqueIds.length; i += 1) {
      await client.query(
        `UPDATE sections SET display_order = $4, updated_by = $5, updated_at = NOW()
         WHERE id = $1 AND school_id = $2 AND class_id = $3`,
        [uniqueIds[i], req.schoolId, body.classId, i + 1, req.user?.id ?? null]
      );
    }

    await writeAdminAudit(
      { req, entityType: 'section', entityId: uniqueIds[0], action: 'reorder', metadata: { classId: body.classId, orderedIds: uniqueIds } },
      client
    );
    await client.query('COMMIT');
    const { rows } = await pool.query(
      `SELECT id, class_id, name, display_order, is_active FROM sections WHERE school_id = $1 AND class_id = $2 ORDER BY display_order ASC, name ASC, id ASC`,
      [req.schoolId, body.classId]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.patch('/sections/:sectionId', async (req, res) => {
  const sectionId = Number(req.params.sectionId);
  const existing = await assertInSchool('sections', sectionId, req.schoolId, 'Section');
  const body = sectionSchema.partial().parse(req.body);
  if (body.classTeacherId) {
    await assertInSchool('teachers', body.classTeacherId, req.schoolId, 'Teacher');
  }
  const normalizedName = body.name !== undefined ? normalizeSectionName(body.name) : null;
  if (normalizedName && normalizedName.toLowerCase() !== existing.name.toLowerCase()) {
    const dup = await pool.query(
      `SELECT id FROM sections WHERE school_id = $1 AND class_id = $2 AND LOWER(name) = LOWER($3) AND id <> $4 LIMIT 1`,
      [req.schoolId, existing.class_id, normalizedName, sectionId]
    );
    if (dup.rows[0]) {
      throw new ApiError(409, `Section "${normalizedName}" already exists for this class`);
    }
  }

  const { rows } = await pool.query(
    `UPDATE sections
     SET name = COALESCE($3, name),
         capacity = CASE WHEN $4::boolean THEN $5 ELSE capacity END,
         class_teacher_id = CASE WHEN $6::boolean THEN $7 ELSE class_teacher_id END,
         display_order = COALESCE($8, display_order),
         is_active = COALESCE($9, is_active),
         updated_by = COALESCE($10, updated_by),
         updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [
      sectionId,
      req.schoolId,
      normalizedName,
      Object.hasOwn(body, 'capacity'),
      body.capacity ?? null,
      Object.hasOwn(body, 'classTeacherId'),
      body.classTeacherId ?? null,
      body.displayOrder ?? null,
      body.isActive ?? null,
      req.user?.id ?? null,
    ]
  );
  await writeAdminAudit({
    req,
    entityType: 'section',
    entityId: sectionId,
    action: 'update',
    metadata: { before: { name: existing.name, is_active: existing.is_active }, changes: body },
  });
  res.json({ success: true, data: rows[0] });
});

router.delete('/sections/:sectionId', async (req, res) => {
  const sectionId = Number(req.params.sectionId);
  const sec = await assertInSchool('sections', sectionId, req.schoolId, 'Section');
  const depsFound = await collectDependencies(pool, req.schoolId, sectionId, SECTION_DEPENDENCY_CHECKS);
  if (depsFound.length > 0) {
    throw new ApiError(
      409,
      `Cannot delete section "${sec.name}" because it has linked ${depsFound.join(', ')}. Deactivate it instead to preserve historical records.`
    );
  }
  await pool.query('DELETE FROM sections WHERE id = $1 AND school_id = $2', [sectionId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'section', entityId: sectionId, action: 'delete', metadata: { name: sec.name } });
  res.json({ success: true, message: 'Section deleted' });
});

// ── Subjects ──
router.get('/subjects', async (req, res) => {
  const { page, limit, offset, search, sortCol, sortDir } = parseListQuery(req.query, {
    allowedSortMap: { id: 'id', name: 'name', code: 'code' },
    defaultSort: 'name',
    defaultDir: 'ASC',
  });
  const params = [req.schoolId];
  let where = 'WHERE school_id = $1';
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (name ILIKE $${params.length} OR COALESCE(code, '') ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM subjects ${where}`, params),
    pool.query(
      `SELECT * FROM subjects ${where} ORDER BY ${sortCol} ${sortDir} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/subjects', async (req, res) => {
  const body = subjectSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO subjects (school_id, name, code) VALUES ($1, $2, $3) RETURNING *`,
    [req.schoolId, body.name, body.code || null]
  );
  await writeAdminAudit({ req, entityType: 'subject', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.patch('/subjects/:subjectId', async (req, res) => {
  const subjectId = Number(req.params.subjectId);
  await assertInSchool('subjects', subjectId, req.schoolId, 'Subject');
  const body = subjectSchema.partial().parse(req.body);
  const { rows } = await pool.query(
    `UPDATE subjects SET name = COALESCE($3, name), code = COALESCE($4, code)
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [subjectId, req.schoolId, body.name ?? null, body.code ?? null]
  );
  await writeAdminAudit({ req, entityType: 'subject', entityId: subjectId, action: 'update', metadata: body });
  res.json({ success: true, data: rows[0] });
});

router.delete('/subjects/:subjectId', async (req, res) => {
  const subjectId = Number(req.params.subjectId);
  await assertInSchool('subjects', subjectId, req.schoolId, 'Subject');
  await pool.query('DELETE FROM subjects WHERE id = $1 AND school_id = $2', [subjectId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'subject', entityId: subjectId, action: 'delete' });
  res.json({ success: true, message: 'Subject deleted' });
});

// ── Class-Subject-Teacher Mapping ──
router.get('/class-subjects', requireFeature('academics'), async (req, res) => {
  const { page, limit, offset } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE cs.school_id = $1';
  if (req.query.academicYearId) {
    params.push(Number(req.query.academicYearId));
    where += ` AND cs.academic_year_id = $${params.length}`;
  }
  if (req.query.classId) {
    params.push(Number(req.query.classId));
    where += ` AND cs.class_id = $${params.length}`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM class_subjects cs ${where}`, params),
    pool.query(
      `SELECT cs.id, cs.academic_year_id, ay.name AS academic_year_name,
              cs.class_id, c.name AS class_name,
              cs.section_id, sec.name AS section_name,
              cs.subject_id, sub.name AS subject_name, sub.code AS subject_code,
              cs.teacher_id, u.name AS teacher_name
       FROM class_subjects cs
       JOIN academic_years ay ON ay.id = cs.academic_year_id
       JOIN classes c ON c.id = cs.class_id
       LEFT JOIN sections sec ON sec.id = cs.section_id
       JOIN subjects sub ON sub.id = cs.subject_id
       LEFT JOIN teachers t ON t.id = cs.teacher_id
       LEFT JOIN users u ON u.id = t.user_id
       ${where}
       ORDER BY c.display_order ASC, sec.display_order ASC NULLS FIRST, sec.name ASC NULLS FIRST, sub.name ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/class-subjects', requireFeature('academics'), async (req, res) => {
  const body = mappingSchema.parse(req.body);
  await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year');
  await assertClassAndSectionInSchool({
    schoolId: req.schoolId,
    classId: body.classId,
    sectionId: body.sectionId ?? null,
    requireActive: true,
  });
  await assertInSchool('subjects', body.subjectId, req.schoolId, 'Subject');
  if (body.teacherId) await assertInSchool('teachers', body.teacherId, req.schoolId, 'Teacher');

  const existing = await pool.query(
    `SELECT id FROM class_subjects
     WHERE school_id = $1 AND academic_year_id = $2 AND class_id = $3
       AND subject_id = $4 AND section_id IS NOT DISTINCT FROM $5`,
    [req.schoolId, body.academicYearId, body.classId, body.subjectId, body.sectionId ?? null]
  );
  let row;
  if (existing.rows[0]) {
    const up = await pool.query(
      `UPDATE class_subjects SET teacher_id = $2 WHERE id = $1 RETURNING *`,
      [existing.rows[0].id, body.teacherId ?? null]
    );
    row = up.rows[0];
  } else {
    const ins = await pool.query(
      `INSERT INTO class_subjects (school_id, academic_year_id, class_id, section_id, subject_id, teacher_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [req.schoolId, body.academicYearId, body.classId, body.sectionId ?? null, body.subjectId, body.teacherId ?? null]
    );
    row = ins.rows[0];
  }
  await writeAdminAudit({ req, entityType: 'class_subject', entityId: row.id, action: 'upsert', metadata: body });
  res.status(201).json({ success: true, data: row });
});

router.delete('/class-subjects/:mappingId', requireFeature('academics'), async (req, res) => {
  const mappingId = Number(req.params.mappingId);
  await assertInSchool('class_subjects', mappingId, req.schoolId, 'Mapping');
  await pool.query('DELETE FROM class_subjects WHERE id = $1 AND school_id = $2', [mappingId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'class_subject', entityId: mappingId, action: 'delete' });
  res.json({ success: true, message: 'Mapping removed' });
});

// ── Grading Scales ──
router.get('/grading-scales', async (req, res) => {
  const { rows: scales } = await pool.query(
    `SELECT * FROM grading_scales WHERE school_id = $1 ORDER BY is_default DESC, id ASC`,
    [req.schoolId]
  );
  const { rows: bands } = await pool.query(
    `SELECT * FROM grading_scale_bands WHERE school_id = $1 ORDER BY min_percentage DESC`,
    [req.schoolId]
  );
  const grouped = scales.map((s) => ({
    ...s,
    bands: bands.filter((b) => b.scale_id === s.id),
  }));
  res.json({ success: true, data: grouped });
});

router.post('/grading-scales', async (req, res) => {
  const body = gradingScaleSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (body.isDefault) {
      await client.query('UPDATE grading_scales SET is_default = FALSE WHERE school_id = $1', [req.schoolId]);
    }
    const { rows } = await client.query(
      `INSERT INTO grading_scales (school_id, name, description, is_default)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.schoolId, body.name, body.description ?? null, body.isDefault]
    );
    const scale = rows[0];
    for (const band of body.bands) {
      await client.query(
        `INSERT INTO grading_scale_bands (scale_id, school_id, min_percentage, max_percentage, grade_label, grade_point, remarks)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [scale.id, req.schoolId, band.minPercentage, band.maxPercentage, band.gradeLabel, band.gradePoint ?? null, band.remarks ?? null]
      );
    }
    await writeAdminAudit({ req, entityType: 'grading_scale', entityId: scale.id, action: 'create', metadata: body }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: scale });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.delete('/grading-scales/:scaleId', async (req, res) => {
  const scaleId = Number(req.params.scaleId);
  await assertInSchool('grading_scales', scaleId, req.schoolId, 'Grading scale');
  await pool.query('DELETE FROM grading_scales WHERE id = $1 AND school_id = $2', [scaleId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'grading_scale', entityId: scaleId, action: 'delete' });
  res.json({ success: true, message: 'Grading scale removed' });
});

// ── Working Days & Holidays Calendar ──
router.get('/working-days', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT working_days, timezone, low_attendance_threshold FROM school_settings WHERE school_id = $1`,
    [req.schoolId]
  );
  res.json({
    success: true,
    data: rows[0] || { working_days: [1, 2, 3, 4, 5, 6], timezone: 'Asia/Kolkata', low_attendance_threshold: 75 },
  });
});

router.put('/working-days', async (req, res) => {
  const body = workingDaysSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO school_settings (school_id, working_days, updated_by, updated_at)
     VALUES ($1, $2::smallint[], $3, NOW())
     ON CONFLICT (school_id) DO UPDATE
       SET working_days = EXCLUDED.working_days, updated_by = EXCLUDED.updated_by, updated_at = NOW()
     RETURNING *`,
    [req.schoolId, body.workingDays, req.user.id]
  );
  await writeAdminAudit({ req, entityType: 'school_settings', entityId: req.schoolId, action: 'update_working_days', metadata: body });
  res.json({ success: true, data: rows[0] });
});

router.get('/holidays', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE h.school_id = $1';
  if (req.query.academicYearId) {
    params.push(Number(req.query.academicYearId));
    where += ` AND h.academic_year_id = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND h.title ILIKE $${params.length}`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM holidays h ${where}`, params),
    pool.query(
      `SELECT h.*, ay.name AS academic_year_name
       FROM holidays h
       LEFT JOIN academic_years ay ON ay.id = h.academic_year_id
       ${where}
       ORDER BY h.start_date ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/holidays', async (req, res) => {
  const body = holidaySchema.parse(req.body);
  if (body.endDate < body.startDate) throw new ApiError(400, 'endDate must be >= startDate');
  await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year');
  const { rows } = await pool.query(
    `INSERT INTO holidays (school_id, academic_year_id, title, holiday_type, start_date, end_date, description, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [req.schoolId, body.academicYearId, body.title, body.holidayType, body.startDate, body.endDate, body.description ?? null, req.user.id]
  );
  await writeAdminAudit({ req, entityType: 'holiday', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.delete('/holidays/:holidayId', async (req, res) => {
  const holidayId = Number(req.params.holidayId);
  await assertInSchool('holidays', holidayId, req.schoolId, 'Holiday');
  await pool.query('DELETE FROM holidays WHERE id = $1 AND school_id = $2', [holidayId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'holiday', entityId: holidayId, action: 'delete' });
  res.json({ success: true, message: 'Holiday deleted' });
});

export default router;
