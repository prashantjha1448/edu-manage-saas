import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import { assertClassAndSectionInSchool, assertInSchool, writeAdminAudit } from './shared.js';

const router = Router({ mergeParams: true });
router.use(
  requireFeature('academics'),
  requireAnyPermission(
    'timetable.view',
    'timetable.create',
    'timetable.edit',
    'timetable.delete',
    'timetable.manage'
  )
);

const timeStr = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/);

const periodSchema = z.object({
  periodNumber: z.coerce.number().int().min(1).max(12),
  label: z.string().trim().min(1).max(50),
  startTime: timeStr,
  endTime: timeStr,
  isBreak: z.boolean().default(false),
});

const slotSchema = z.object({
  academicYearId: z.coerce.number().int().positive(),
  classId: z.coerce.number().int().positive(),
  sectionId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number().int().positive(),
  teacherId: z.coerce.number().int().positive(),
  dayOfWeek: z.coerce.number().int().min(1).max(7),
  periodNumber: z.coerce.number().int().min(1).max(12),
  startTime: timeStr,
  endTime: timeStr,
  roomNumber: z.string().trim().max(30).nullable().optional(),
});

const substituteSchema = z.object({
  timetableId: z.coerce.number().int().positive(),
  substituteDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  substituteTeacherId: z.coerce.number().int().positive(),
  reason: z.string().trim().max(300).nullable().optional(),
});

// ── Period Timings ──
router.get('/periods', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM timetable_periods WHERE school_id = $1 ORDER BY period_number ASC`,
    [req.schoolId]
  );
  res.json({ success: true, data: rows });
});

router.post('/periods', async (req, res) => {
  const body = periodSchema.parse(req.body);
  if (body.endTime <= body.startTime) {
    throw new ApiError(400, 'endTime must be after startTime');
  }
  const { rows } = await pool.query(
    `INSERT INTO timetable_periods (school_id, period_number, label, start_time, end_time, is_break)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (school_id, period_number) DO UPDATE
       SET label = EXCLUDED.label, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time, is_break = EXCLUDED.is_break
     RETURNING *`,
    [req.schoolId, body.periodNumber, body.label, body.startTime, body.endTime, body.isBreak]
  );
  await writeAdminAudit({ req, entityType: 'timetable_period', entityId: rows[0].id, action: 'upsert', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

// ── Class / Teacher Timetable Grid + Clash Detection ──
router.get('/slots', async (req, res) => {
  const params = [req.schoolId];
  let where = 'WHERE tt.school_id = $1';
  if (req.query.academicYearId) {
    params.push(Number(req.query.academicYearId));
    where += ` AND tt.academic_year_id = $${params.length}`;
  }
  if (req.query.sectionId) {
    params.push(Number(req.query.sectionId));
    where += ` AND tt.section_id = $${params.length}`;
  }
  if (req.query.teacherId) {
    params.push(Number(req.query.teacherId));
    where += ` AND tt.teacher_id = $${params.length}`;
  }
  const { rows } = await pool.query(
    `SELECT tt.*, c.name AS class_name, sec.name AS section_name,
            sub.name AS subject_name, u.name AS teacher_name
     FROM timetables tt
     JOIN classes c ON c.id = tt.class_id
     JOIN sections sec ON sec.id = tt.section_id
     JOIN subjects sub ON sub.id = tt.subject_id
     JOIN teachers t ON t.id = tt.teacher_id
     JOIN users u ON u.id = t.user_id
     ${where}
     ORDER BY tt.day_of_week ASC, tt.period_number ASC`,
    params
  );
  res.json({ success: true, data: rows });
});

router.post('/slots', async (req, res) => {
  const body = slotSchema.parse(req.body);
  if (body.endTime <= body.startTime) {
    throw new ApiError(400, 'endTime must be after startTime');
  }
  await Promise.all([
    assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year'),
    assertClassAndSectionInSchool({
      schoolId: req.schoolId,
      classId: body.classId,
      sectionId: body.sectionId,
      requireActive: true,
    }),
    assertInSchool('subjects', body.subjectId, req.schoolId, 'Subject'),
    assertInSchool('teachers', body.teacherId, req.schoolId, 'Teacher'),
  ]);

  // Explicit Clash Checks: Section slot, Teacher clash, and Room clash
  const clash = await pool.query(
    `SELECT
       EXISTS(SELECT 1 FROM timetables WHERE school_id = $1 AND academic_year_id = $2 AND section_id = $3 AND day_of_week = $4 AND period_number = $5) AS section_clash,
       EXISTS(SELECT 1 FROM timetables WHERE school_id = $1 AND academic_year_id = $2 AND teacher_id = $6 AND day_of_week = $4 AND period_number = $5) AS teacher_clash,
       ($7::text IS NOT NULL AND EXISTS(SELECT 1 FROM timetables WHERE school_id = $1 AND academic_year_id = $2 AND room_number = $7 AND day_of_week = $4 AND period_number = $5)) AS room_clash`,
    [req.schoolId, body.academicYearId, body.sectionId, body.dayOfWeek, body.periodNumber, body.teacherId, body.roomNumber || null]
  );
  if (clash.rows[0].section_clash) throw new ApiError(409, 'Clash detected: section already has a class in this period');
  if (clash.rows[0].teacher_clash) throw new ApiError(409, 'Clash detected: teacher is already assigned to another class in this period');
  if (clash.rows[0].room_clash) throw new ApiError(409, `Clash detected: room ${body.roomNumber} is already occupied in this period`);

  const { rows } = await pool.query(
    `INSERT INTO timetables
      (school_id, academic_year_id, class_id, section_id, subject_id, teacher_id, day_of_week, period_number, start_time, end_time, room_number)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [req.schoolId, body.academicYearId, body.classId, body.sectionId, body.subjectId, body.teacherId, body.dayOfWeek, body.periodNumber, body.startTime, body.endTime, body.roomNumber || null]
  );
  await writeAdminAudit({ req, entityType: 'timetable_slot', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.delete('/slots/:slotId', async (req, res) => {
  const slotId = Number(req.params.slotId);
  await assertInSchool('timetables', slotId, req.schoolId, 'Timetable slot');
  await pool.query('DELETE FROM timetables WHERE id = $1 AND school_id = $2', [slotId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'timetable_slot', entityId: slotId, action: 'delete' });
  res.json({ success: true, message: 'Timetable slot deleted' });
});

// ── Substitute Teacher Allocation ──
router.get('/substitutes', async (req, res) => {
  const dateFilter = req.query.date ? String(req.query.date) : null;
  const params = [req.schoolId];
  let where = 'WHERE ts.school_id = $1';
  if (dateFilter) {
    params.push(dateFilter);
    where += ` AND ts.substitute_date = $${params.length}`;
  }
  const { rows } = await pool.query(
    `SELECT ts.*, tt.day_of_week, tt.period_number, tt.start_time, tt.end_time,
            c.name AS class_name, sec.name AS section_name, sub.name AS subject_name,
            ou.name AS original_teacher_name, su.name AS substitute_teacher_name
     FROM timetable_substitutes ts
     JOIN timetables tt ON tt.id = ts.timetable_id
     JOIN classes c ON c.id = tt.class_id
     JOIN sections sec ON sec.id = tt.section_id
     JOIN subjects sub ON sub.id = tt.subject_id
     JOIN teachers ot ON ot.id = ts.original_teacher_id JOIN users ou ON ou.id = ot.user_id
     JOIN teachers st ON st.id = ts.substitute_teacher_id JOIN users su ON su.id = st.user_id
     ${where}
     ORDER BY ts.substitute_date DESC, tt.period_number ASC
     LIMIT 100`,
    params
  );
  res.json({ success: true, data: rows });
});

router.post('/substitutes', async (req, res) => {
  const body = substituteSchema.parse(req.body);
  const slot = await assertInSchool('timetables', body.timetableId, req.schoolId, 'Timetable slot');
  await assertInSchool('teachers', body.substituteTeacherId, req.schoolId, 'Substitute teacher');
  if (slot.teacher_id === body.substituteTeacherId) {
    throw new ApiError(400, 'Substitute teacher must differ from original teacher');
  }
  const teacherBusy = await pool.query(
    `SELECT 1 FROM timetables
     WHERE school_id = $1 AND academic_year_id = $2 AND teacher_id = $3
       AND day_of_week = $4 AND period_number = $5
     LIMIT 1`,
    [req.schoolId, slot.academic_year_id, body.substituteTeacherId, slot.day_of_week, slot.period_number]
  );
  if (teacherBusy.rows[0]) {
    throw new ApiError(409, 'Substitute teacher already has another regular class in this period');
  }
  const { rows } = await pool.query(
    `INSERT INTO timetable_substitutes
      (school_id, timetable_id, substitute_date, original_teacher_id, substitute_teacher_id, reason, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (timetable_id, substitute_date) DO UPDATE
       SET substitute_teacher_id = EXCLUDED.substitute_teacher_id, reason = EXCLUDED.reason
     RETURNING *`,
    [req.schoolId, body.timetableId, body.substituteDate, slot.teacher_id, body.substituteTeacherId, body.reason ?? null, req.user.id]
  );
  await writeAdminAudit({ req, entityType: 'timetable_substitute', entityId: rows[0].id, action: 'assign_substitute', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.delete('/substitutes/:subId', async (req, res) => {
  const subId = Number(req.params.subId);
  await assertInSchool('timetable_substitutes', subId, req.schoolId, 'Substitute entry');
  await pool.query('DELETE FROM timetable_substitutes WHERE id = $1 AND school_id = $2', [subId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'timetable_substitute', entityId: subId, action: 'delete' });
  res.json({ success: true, message: 'Substitute removed' });
});

export default router;
