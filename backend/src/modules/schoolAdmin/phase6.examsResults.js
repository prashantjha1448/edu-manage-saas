import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import { calculateGrade } from '../academics/academics.service.js';
import { assertInSchool, paginatedResponse, parseListQuery, writeAdminAudit } from './shared.js';

const router = Router({ mergeParams: true });
router.use(
  requireFeature('academics'),
  requireAnyPermission(
    'exams.view',
    'exams.create',
    'exams.marks.enter',
    'exams.marks.verify',
    'exams.publish',
    'exams.export',
    'exams.manage'
  )
);

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeStr = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/);

const examSchema = z.object({
  academicYearId: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(100),
  examType: z.enum(['unit_test', 'midterm', 'final', 'practical', 'other']).default('midterm'),
  startDate: dateStr,
  endDate: dateStr,
});

const scheduleSchema = z.object({
  classId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number().int().positive(),
  examDate: dateStr,
  startTime: timeStr.nullable().optional(),
  endTime: timeStr.nullable().optional(),
  maxMarks: z.coerce.number().positive().default(100),
  passingMarks: z.coerce.number().min(0).default(33),
  roomNumber: z.string().trim().max(30).nullable().optional(),
});

const bulkMarksSchema = z.object({
  classId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number().int().positive(),
  maxMarks: z.coerce.number().positive(),
  entries: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        marksObtained: z.coerce.number().min(0).nullable().optional(),
        isAbsent: z.boolean().default(false),
        remarks: z.string().trim().max(255).nullable().optional(),
      })
    )
    .min(1),
});

// ── Exams CRUD, Lock/Unlock & Publish/Unpublish ──
router.get('/exams', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE ex.school_id = $1';
  if (req.query.academicYearId) {
    params.push(Number(req.query.academicYearId));
    where += ` AND ex.academic_year_id = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND ex.name ILIKE $${params.length}`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM exams ex ${where}`, params),
    pool.query(
      `SELECT ex.*, ay.name AS academic_year_name,
              (SELECT COUNT(*)::int FROM exam_schedules es WHERE es.exam_id = ex.id) AS schedule_count,
              (SELECT COUNT(*)::int FROM marks m WHERE m.exam_id = ex.id) AS marks_count
       FROM exams ex
       JOIN academic_years ay ON ay.id = ex.academic_year_id
       ${where}
       ORDER BY ex.start_date DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/exams', async (req, res) => {
  const body = examSchema.parse(req.body);
  if (body.endDate < body.startDate) throw new ApiError(400, 'endDate must be >= startDate');
  await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year');
  const { rows } = await pool.query(
    `INSERT INTO exams (school_id, academic_year_id, name, exam_type, start_date, end_date)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [req.schoolId, body.academicYearId, body.name, body.examType, body.startDate, body.endDate]
  );
  await writeAdminAudit({ req, entityType: 'exam', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.patch('/exams/:examId/state', async (req, res) => {
  const examId = Number(req.params.examId);
  await assertInSchool('exams', examId, req.schoolId, 'Exam');
  const body = z.object({
    isPublished: z.boolean().optional(),
    marksLocked: z.boolean().optional(),
  }).parse(req.body);
  const { rows } = await pool.query(
    `UPDATE exams
     SET is_published = COALESCE($3, is_published),
         marks_locked = COALESCE($4, marks_locked),
         locked_at = CASE WHEN $4 IS TRUE THEN NOW() WHEN $4 IS FALSE THEN NULL ELSE locked_at END,
         locked_by = CASE WHEN $4 IS TRUE THEN $5 WHEN $4 IS FALSE THEN NULL ELSE locked_by END
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [examId, req.schoolId, body.isPublished ?? null, body.marksLocked ?? null, req.user.id]
  );
  await writeAdminAudit({ req, entityType: 'exam', entityId: examId, action: 'update_state', metadata: body });
  res.json({ success: true, data: rows[0] });
});

// ── Exam Schedule ──
router.get('/exams/:examId/schedule', async (req, res) => {
  const examId = Number(req.params.examId);
  await assertInSchool('exams', examId, req.schoolId, 'Exam');
  const params = [req.schoolId, examId];
  let filter = '';
  if (req.query.classId) {
    params.push(Number(req.query.classId));
    filter = `AND es.class_id = $${params.length}`;
  }
  const { rows } = await pool.query(
    `SELECT es.*, c.name AS class_name, sub.name AS subject_name
     FROM exam_schedules es
     JOIN classes c ON c.id = es.class_id
     JOIN subjects sub ON sub.id = es.subject_id
     WHERE es.school_id = $1 AND es.exam_id = $2 ${filter}
     ORDER BY es.exam_date ASC, c.display_order ASC, sub.name ASC`,
    params
  );
  res.json({ success: true, data: rows });
});

router.post('/exams/:examId/schedule', async (req, res) => {
  const examId = Number(req.params.examId);
  await assertInSchool('exams', examId, req.schoolId, 'Exam');
  const body = scheduleSchema.parse(req.body);
  await assertInSchool('classes', body.classId, req.schoolId, 'Class');
  await assertInSchool('subjects', body.subjectId, req.schoolId, 'Subject');
  const { rows } = await pool.query(
    `INSERT INTO exam_schedules
      (school_id, exam_id, class_id, subject_id, exam_date, start_time, end_time, max_marks, passing_marks, room_number)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (exam_id, class_id, subject_id) DO UPDATE
       SET exam_date = EXCLUDED.exam_date, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time,
           max_marks = EXCLUDED.max_marks, passing_marks = EXCLUDED.passing_marks, room_number = EXCLUDED.room_number
     RETURNING *`,
    [req.schoolId, examId, body.classId, body.subjectId, body.examDate, body.startTime ?? null, body.endTime ?? null, body.maxMarks, body.passingMarks, body.roomNumber ?? null]
  );
  await writeAdminAudit({ req, entityType: 'exam_schedule', entityId: rows[0].id, action: 'upsert', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

// ── Marks Entry (honors marks_locked) ──
router.get('/exams/:examId/marks-sheet', async (req, res) => {
  const examId = Number(req.params.examId);
  const classId = Number(req.query.classId);
  const subjectId = Number(req.query.subjectId);
  const exam = await assertInSchool('exams', examId, req.schoolId, 'Exam');
  if (!classId || !subjectId) throw new ApiError(400, 'classId and subjectId are required');

  const { rows } = await pool.query(
    `SELECT s.id AS student_id, s.full_name, s.scholar_number, e.id AS enrollment_id, e.roll_number,
            m.marks_obtained, m.max_marks, COALESCE(m.is_absent, FALSE) AS is_absent, m.remarks
     FROM enrollments e
     JOIN students s ON s.id = e.student_id
     LEFT JOIN marks m
       ON m.exam_id = $2 AND m.enrollment_id = e.id AND m.subject_id = $4 AND m.school_id = $1
     WHERE e.school_id = $1 AND e.academic_year_id = $3 AND e.class_id = $5 AND e.status = 'active'
     ORDER BY e.roll_number ASC NULLS LAST, s.full_name ASC`,
    [req.schoolId, examId, exam.academic_year_id, subjectId, classId]
  );
  res.json({ success: true, data: { exam, rows } });
});

router.post('/exams/:examId/marks/bulk', async (req, res) => {
  const examId = Number(req.params.examId);
  const exam = await assertInSchool('exams', examId, req.schoolId, 'Exam');
  if (exam.marks_locked) {
    throw new ApiError(409, 'Marks entry is locked for this exam. Unlock it before editing.');
  }
  const body = bulkMarksSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const entry of body.entries) {
      if (!entry.isAbsent && (entry.marksObtained === null || entry.marksObtained === undefined || entry.marksObtained > body.maxMarks)) {
        throw new ApiError(400, `Invalid marks for student #${entry.studentId}`);
      }
      const enrRes = await client.query(
        `SELECT id FROM enrollments
         WHERE school_id = $1 AND student_id = $2 AND academic_year_id = $3 AND class_id = $4 AND status = 'active'
         LIMIT 1`,
        [req.schoolId, entry.studentId, exam.academic_year_id, body.classId]
      );
      if (!enrRes.rows[0]) {
        throw new ApiError(400, `Student #${entry.studentId} is not actively enrolled in selected class`);
      }
      await client.query(
        `INSERT INTO marks
          (school_id, exam_id, enrollment_id, student_id, subject_id, max_marks, marks_obtained, is_absent, remarks, entered_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (exam_id, enrollment_id, subject_id) DO UPDATE
           SET max_marks = EXCLUDED.max_marks, marks_obtained = EXCLUDED.marks_obtained,
               is_absent = EXCLUDED.is_absent, remarks = EXCLUDED.remarks, entered_by = EXCLUDED.entered_by, updated_at = NOW()`,
        [
          req.schoolId,
          examId,
          enrRes.rows[0].id,
          entry.studentId,
          body.subjectId,
          body.maxMarks,
          entry.isAbsent ? null : entry.marksObtained,
          entry.isAbsent,
          entry.remarks ?? null,
          req.user.id,
        ]
      );
    }
    await writeAdminAudit({
      req,
      entityType: 'exam_marks',
      entityId: examId,
      action: 'admin_bulk_marks',
      metadata: { classId: body.classId, subjectId: body.subjectId, count: body.entries.length },
    }, client);
    await client.query('COMMIT');
    res.json({ success: true, data: { savedCount: body.entries.length } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Result Processing, Ranks & Printable Report Card ──
router.get('/exams/:examId/results', async (req, res) => {
  const examId = Number(req.params.examId);
  const classId = req.query.classId ? Number(req.query.classId) : null;
  const exam = await assertInSchool('exams', examId, req.schoolId, 'Exam');

  const [{ rows: scaleBands }, { rows: markRows }] = await Promise.all([
    pool.query(
      `SELECT gsb.*
       FROM grading_scale_bands gsb
       JOIN grading_scales gs ON gs.id = gsb.scale_id
       WHERE gs.school_id = $1 AND gs.is_default = TRUE
       ORDER BY gsb.min_percentage DESC`,
      [req.schoolId]
    ),
    pool.query(
      `SELECT s.id AS student_id, s.full_name, s.scholar_number, c.name AS class_name, sec.name AS section_name,
              sub.name AS subject_name, m.marks_obtained, m.max_marks, m.is_absent, m.remarks
       FROM marks m
       JOIN students s ON s.id = m.student_id
       JOIN enrollments e ON e.id = m.enrollment_id
       JOIN classes c ON c.id = e.class_id
       JOIN sections sec ON sec.id = e.section_id
       JOIN subjects sub ON sub.id = m.subject_id
       WHERE m.school_id = $1 AND m.exam_id = $2 ${classId ? 'AND e.class_id = $3' : ''}
       ORDER BY s.id, sub.name`,
      classId ? [req.schoolId, examId, classId] : [req.schoolId, examId]
    ),
  ]);

  const byStudent = new Map();
  for (const r of markRows) {
    if (!byStudent.has(r.student_id)) {
      byStudent.set(r.student_id, {
        studentId: r.student_id,
        fullName: r.full_name,
        scholarNumber: r.scholar_number,
        className: r.class_name,
        sectionName: r.section_name,
        subjects: [],
        totalObtained: 0,
        totalMax: 0,
      });
    }
    const st = byStudent.get(r.student_id);
    const maxM = Number(r.max_marks);
    const obt = r.is_absent ? 0 : Number(r.marks_obtained || 0);
    st.totalMax += maxM;
    st.totalObtained += obt;
    st.subjects.push({
      subjectName: r.subject_name,
      maxMarks: maxM,
      marksObtained: r.is_absent ? null : obt,
      isAbsent: r.is_absent,
      remarks: r.remarks,
    });
  }

  const pickGrade = (pct) => {
    const band = scaleBands.find((b) => pct >= Number(b.min_percentage) && pct <= Number(b.max_percentage));
    return band ? band.grade_label : calculateGrade(pct);
  };

  const results = Array.from(byStudent.values())
    .map((st) => {
      const pct = st.totalMax > 0 ? Number(((st.totalObtained / st.totalMax) * 100).toFixed(2)) : 0;
      return {
        ...st,
        percentage: pct,
        grade: pickGrade(pct),
        resultStatus: pct >= 33 ? 'PASS' : 'NEEDS IMPROVEMENT',
      };
    })
    .sort((a, b) => b.percentage - a.percentage)
    .map((st, idx) => ({ ...st, rank: idx + 1 }));

  res.json({ success: true, data: { exam, results } });
});

export default router;
