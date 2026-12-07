import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import { bulkUpsertStudentAttendanceTx } from '../attendance/attendance.repository.js';
import {
  assertClassAndSectionInSchool,
  assertInSchool,
  paginatedResponse,
  parseListQuery,
  writeAdminAudit,
} from './shared.js';

const router = Router({ mergeParams: true });
router.use(
  requireFeature('attendance'),
  requireAnyPermission(
    'attendance.view',
    'attendance.mark',
    'attendance.edit',
    'attendance.leaves.approve',
    'attendance.export',
    'attendance.manage'
  )
);

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const studentBulkAttendanceSchema = z.object({
  classId: z.coerce.number().int().positive(),
  sectionId: z.coerce.number().int().positive().nullable().optional(),
  attendanceDate: dateStr,
  entries: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        status: z.enum(['present', 'absent', 'late', 'half_day', 'excused']),
        remarks: z.string().trim().max(255).nullable().optional(),
      })
    )
    .min(1),
});

const employeeAttendanceSchema = z.object({
  attendanceDate: dateStr,
  entries: z
    .array(
      z
        .object({
          employeeType: z.enum(['teacher', 'staff']).optional(),
          employeeId: z.coerce.number().int().positive().optional(),
          userId: z.coerce.number().int().positive().optional(),
          status: z.enum(['present', 'absent', 'late', 'half_day', 'on_leave']),
          remarks: z.string().trim().max(255).nullable().optional(),
        })
        .refine(
          (entry) => Boolean((entry.employeeType && entry.employeeId) || entry.userId),
          { message: 'Each entry must provide employeeType + employeeId or userId' }
        )
    )
    .min(1),
});

const reviewLeaveSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  reviewNote: z.string().trim().max(500).nullable().optional(),
});

// ── Student Roll & Attendance View / Correct ──
router.get('/students', async (req, res) => {
  const classId = Number(req.query.classId);
  const sectionId = req.query.sectionId ? Number(req.query.sectionId) : null;
  const attendanceDate = String(req.query.date || new Date().toISOString().slice(0, 10));
  if (!Number.isInteger(classId) || classId <= 0) {
    throw new ApiError(400, 'classId is required');
  }
  await assertClassAndSectionInSchool({
    schoolId: req.schoolId,
    classId,
    sectionId,
    requireActive: false,
  });

  const params = [req.schoolId, classId, attendanceDate];
  let secFilter = '';
  if (sectionId) {
    params.push(sectionId);
    secFilter = `AND e.section_id = $${params.length}`;
  }
  const { rows } = await pool.query(
    `SELECT s.id AS student_id, s.full_name, s.scholar_number, e.id AS enrollment_id, e.roll_number,
            sec.id AS section_id, sec.name AS section_name,
            COALESCE(sa.status, 'unmarked') AS status, sa.remarks
     FROM enrollments e
     JOIN students s ON s.id = e.student_id
     LEFT JOIN sections sec ON sec.id = e.section_id
     LEFT JOIN student_attendance sa
       ON sa.student_id = s.id AND sa.school_id = e.school_id AND sa.attendance_date = $3
     WHERE e.school_id = $1 AND e.class_id = $2 AND e.status = 'active' AND s.status = 'active' ${secFilter}
     ORDER BY sec.display_order ASC NULLS LAST, sec.name ASC NULLS LAST, e.roll_number ASC NULLS LAST, s.full_name ASC`,
    params
  );
  res.json({ success: true, data: rows });
});

router.post('/students/bulk', async (req, res) => {
  const body = studentBulkAttendanceSchema.parse(req.body);
  const seen = new Set();
  for (const item of body.entries) {
    if (seen.has(item.studentId)) {
      throw new ApiError(400, `Duplicate attendance entry for student ${item.studentId}`);
    }
    seen.add(item.studentId);
  }

  const saved = await bulkUpsertStudentAttendanceTx({
    schoolId: req.schoolId,
    classId: body.classId,
    sectionId: body.sectionId ?? null,
    attendanceDate: body.attendanceDate,
    records: body.entries,
    markedBy: req.user.id,
    ipAddress: req.ip,
  });

  res.json({ success: true, data: { savedCount: saved.length, records: saved } });
});

// ── Employee (Teachers & Staff) Attendance View / Correct ──
router.get('/employees', async (req, res) => {
  const attendanceDate = String(req.query.date || new Date().toISOString().slice(0, 10));
  const { rows } = await pool.query(
    `SELECT emp.employee_type, emp.employee_id, emp.user_id, emp.full_name, emp.employee_code, emp.role_label,
            COALESCE(ea.status, 'unmarked') AS status, ea.check_in_at, ea.check_out_at, ea.remarks
     FROM (
       SELECT 'teacher'::text AS employee_type, t.id AS employee_id, t.user_id,
              u.name AS full_name, t.employee_code, 'teacher'::text AS role_label
       FROM teachers t
       JOIN users u ON u.id = t.user_id
       WHERE t.school_id = $1 AND t.status = 'active'
       UNION ALL
       SELECT 'staff'::text AS employee_type, st.id AS employee_id, st.user_id,
              st.full_name, st.employee_code, st.staff_type AS role_label
       FROM staff st
       WHERE st.school_id = $1 AND st.status = 'active'
     ) emp
     LEFT JOIN employee_attendance ea
       ON ea.school_id = $1
      AND ea.attendance_date = $2
      AND (
        (emp.employee_type = 'teacher' AND ea.teacher_id = emp.employee_id)
        OR (emp.employee_type = 'staff' AND ea.staff_id = emp.employee_id)
      )
     ORDER BY emp.role_label ASC, emp.full_name ASC`,
    [req.schoolId, attendanceDate]
  );
  res.json({ success: true, data: rows });
});

router.post('/employees/bulk', async (req, res) => {
  const body = employeeAttendanceSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const [teachersRes, staffRes] = await Promise.all([
      client.query(`SELECT id, user_id FROM teachers WHERE school_id = $1`, [req.schoolId]),
      client.query(`SELECT id, user_id FROM staff WHERE school_id = $1`, [req.schoolId]),
    ]);

    const teacherIds = new Set(teachersRes.rows.map((r) => Number(r.id)));
    const staffIds = new Set(staffRes.rows.map((r) => Number(r.id)));
    const teacherByUserId = new Map(
      teachersRes.rows.filter((r) => r.user_id).map((r) => [Number(r.user_id), Number(r.id)])
    );
    const staffByUserId = new Map(
      staffRes.rows.filter((r) => r.user_id).map((r) => [Number(r.user_id), Number(r.id)])
    );

    const seenKeys = new Set();
    let savedCount = 0;

    for (const item of body.entries) {
      let resolvedType = item.employeeType || null;
      let resolvedId = item.employeeId ? Number(item.employeeId) : null;

      if (!resolvedType || !resolvedId) {
        const uid = Number(item.userId);
        if (teacherByUserId.has(uid)) {
          resolvedType = 'teacher';
          resolvedId = teacherByUserId.get(uid);
        } else if (staffByUserId.has(uid)) {
          resolvedType = 'staff';
          resolvedId = staffByUserId.get(uid);
        }
      }

      const valid =
        (resolvedType === 'teacher' && teacherIds.has(resolvedId)) ||
        (resolvedType === 'staff' && staffIds.has(resolvedId));
      if (!valid) {
        throw new ApiError(400, 'Employee does not belong to this school');
      }

      const dedupKey = `${resolvedType}:${resolvedId}`;
      if (seenKeys.has(dedupKey)) {
        throw new ApiError(400, `Duplicate attendance entry for ${resolvedType} #${resolvedId}`);
      }
      seenKeys.add(dedupKey);

      const teacherId = resolvedType === 'teacher' ? resolvedId : null;
      const staffId = resolvedType === 'staff' ? resolvedId : null;
      const conflictTarget =
        resolvedType === 'teacher'
          ? '(teacher_id, attendance_date) WHERE teacher_id IS NOT NULL'
          : '(staff_id, attendance_date) WHERE staff_id IS NOT NULL';

      await client.query(
        `INSERT INTO employee_attendance (
           school_id, teacher_id, staff_id, attendance_date, status, remarks, marked_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT ${conflictTarget}
         DO UPDATE SET
           status = EXCLUDED.status,
           remarks = EXCLUDED.remarks,
           marked_by = EXCLUDED.marked_by,
           updated_at = NOW()`,
        [
          req.schoolId,
          teacherId,
          staffId,
          body.attendanceDate,
          item.status,
          item.remarks ?? null,
          req.user.id,
        ]
      );
      savedCount += 1;
    }

    await writeAdminAudit(
      {
        req,
        entityType: 'employee_attendance',
        entityId: req.schoolId,
        action: 'admin_bulk_mark',
        metadata: { count: savedCount, date: body.attendanceDate },
      },
      client
    );
    await client.query('COMMIT');
    res.json({ success: true, data: { savedCount } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Daily / Monthly Summary & Low-Attendance Alerts ──
router.get('/summary', async (req, res) => {
  const month = String(req.query.month || new Date().toISOString().slice(0, 7)); // YYYY-MM
  const { rows: settingsRows } = await pool.query(
    `SELECT low_attendance_threshold FROM school_settings WHERE school_id = $1`,
    [req.schoolId]
  );
  const threshold = Number(settingsRows[0]?.low_attendance_threshold ?? 75);

  const [{ rows: stuDaily }, { rows: empDaily }, { rows: lowAlerts }] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'present')::int AS present,
              COUNT(*) FILTER (WHERE status = 'absent')::int AS absent,
              COUNT(*) FILTER (WHERE status = 'late')::int AS late,
              COUNT(*)::int AS total
       FROM student_attendance
       WHERE school_id = $1 AND to_char(attendance_date, 'YYYY-MM') = $2`,
      [req.schoolId, month]
    ),
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'present')::int AS present,
              COUNT(*) FILTER (WHERE status = 'absent')::int AS absent,
              COUNT(*) FILTER (WHERE status = 'on_leave')::int AS on_leave,
              COUNT(*)::int AS total
       FROM employee_attendance
       WHERE school_id = $1 AND to_char(attendance_date, 'YYYY-MM') = $2`,
      [req.schoolId, month]
    ),
    pool.query(
      `SELECT s.id AS student_id, s.full_name, s.scholar_number, c.name AS class_name,
              COUNT(*) FILTER (WHERE sa.status IN ('present', 'late'))::int AS present_days,
              COUNT(*)::int AS total_days,
              ROUND((COUNT(*) FILTER (WHERE sa.status IN ('present', 'late'))::numeric / NULLIF(COUNT(*), 0)) * 100, 1) AS attendance_pct
       FROM student_attendance sa
       JOIN students s ON s.id = sa.student_id
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.status = 'active'
       LEFT JOIN classes c ON c.id = e.class_id
       WHERE sa.school_id = $1
       GROUP BY s.id, c.name
       HAVING COUNT(*) >= 1
          AND ROUND((COUNT(*) FILTER (WHERE sa.status IN ('present', 'late'))::numeric / COUNT(*)) * 100, 1) < $2
       ORDER BY attendance_pct ASC
       LIMIT 50`,
      [req.schoolId, threshold]
    ),
  ]);

  res.json({
    success: true,
    data: {
      month,
      threshold,
      studentMonthly: stuDaily[0],
      employeeMonthly: empDaily[0],
      lowAttendanceAlerts: lowAlerts,
    },
  });
});

// ── Leaves Listing & Approve / Reject ──
router.get('/leaves', requireFeature('leaves'), async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE l.school_id = $1';
  if (req.query.status) {
    params.push(String(req.query.status));
    where += ` AND l.status = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (u.name ILIKE $${params.length} OR l.reason ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM leaves l LEFT JOIN users u ON u.id = l.applied_by_user_id ${where}`, params),
    pool.query(
      `SELECT l.*, u.name AS applicant_name,
              CASE
                WHEN l.teacher_id IS NOT NULL THEN 'teacher'
                WHEN l.staff_id IS NOT NULL THEN 'staff'
                ELSE 'student'
              END AS applicant_category
       FROM leaves l
       LEFT JOIN users u ON u.id = l.applied_by_user_id
       ${where}
       ORDER BY CASE WHEN l.status = 'pending' THEN 0 ELSE 1 END, l.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.patch('/leaves/:leaveId', requireFeature('leaves'), async (req, res) => {
  const leaveId = Number(req.params.leaveId);
  await assertInSchool('leaves', leaveId, req.schoolId, 'Leave request');
  const body = reviewLeaveSchema.parse(req.body);
  const { rows } = await pool.query(
    `UPDATE leaves
     SET status = $3, reviewed_by = $4, reviewed_at = NOW(), review_note = $5, updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [leaveId, req.schoolId, body.status, req.user.id, body.reviewNote ?? null]
  );
  await writeAdminAudit({ req, entityType: 'leave', entityId: leaveId, action: `leave_${body.status}`, metadata: body });
  res.json({ success: true, data: rows[0] });
});

export default router;
