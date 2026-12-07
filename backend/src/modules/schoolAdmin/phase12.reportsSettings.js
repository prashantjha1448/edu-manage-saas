import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import {
  ADMIN_PERMISSION_CATALOG,
  ALL_PERMISSION_KEYS,
  DEFAULT_ROLE_PERMISSIONS,
  requireAnyPermission,
} from '../../middlewares/rbac.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { writeAdminAudit } from './shared.js';

const router = Router({ mergeParams: true });

// ── Executive Analytics & Reports (Attendance, Fees, Results) ──
router.get('/analytics', requireFeature('analytics'), requireAnyPermission('reports.view'), async (req, res) => {
  const [{ rows: attTrend }, { rows: feeSummary }, { rows: expSummary }, { rows: examStats }, { rows: classDist }] =
    await Promise.all([
      pool.query(
        `SELECT to_char(attendance_date, 'YYYY-MM-DD') AS day,
                COUNT(*) FILTER (WHERE status IN ('present', 'late'))::int AS present,
                COUNT(*) FILTER (WHERE status = 'absent')::int AS absent
         FROM student_attendance
         WHERE school_id = $1 AND attendance_date >= CURRENT_DATE - INTERVAL '14 days'
         GROUP BY attendance_date
         ORDER BY attendance_date ASC`,
        [req.schoolId]
      ),
      pool.query(
        `SELECT COALESCE(SUM(base_amount_paise - discount_paise + late_fee_paise), 0)::bigint AS total_billed_paise,
                COALESCE(SUM(paid_paise), 0)::bigint AS total_collected_paise,
                COUNT(*) FILTER (WHERE status IN ('pending', 'partial'))::int AS open_invoices
         FROM student_fees WHERE school_id = $1`,
        [req.schoolId]
      ),
      pool.query(
        `SELECT COALESCE(SUM(amount_paise), 0)::bigint AS total_expenses_paise FROM school_expenses WHERE school_id = $1`,
        [req.schoolId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS total_marks,
                COALESCE(ROUND(AVG((marks_obtained / NULLIF(max_marks, 0)) * 100), 1), 0) AS avg_percentage
         FROM marks WHERE school_id = $1 AND is_absent = FALSE`,
        [req.schoolId]
      ),
      pool.query(
        `SELECT c.name AS class_name, COUNT(e.id)::int AS student_count
         FROM classes c
         LEFT JOIN enrollments e ON e.class_id = c.id AND e.status = 'active'
         WHERE c.school_id = $1
         GROUP BY c.id, c.name, c.display_order
         ORDER BY c.display_order ASC`,
        [req.schoolId]
      ),
    ]);

  res.json({
    success: true,
    data: {
      attendanceTrend: attTrend,
      fees: feeSummary[0],
      expenses: expSummary[0],
      exams: examStats[0],
      classEnrollment: classDist,
    },
  });
});

// ── CSV / Excel-compatible Exports (UTF-8 BOM) ──
const EXPORT_QUERIES = {
  students: (schoolId) =>
    pool.query(
      `SELECT s.id, s.scholar_number, s.full_name, s.gender, s.dob, s.status, c.name AS class_name
       FROM students s
       LEFT JOIN enrollments e ON e.student_id = s.id AND e.status = 'active'
       LEFT JOIN classes c ON c.id = e.class_id
       WHERE s.school_id = $1 ORDER BY s.id DESC`,
      [schoolId]
    ),
  dues: (schoolId) =>
    pool.query(
      `SELECT sf.id, s.scholar_number, s.full_name, fs.name AS fee_name, sf.period_label,
              ROUND((sf.base_amount_paise - sf.discount_paise + sf.late_fee_paise) / 100.0, 2) AS net_inr,
              ROUND(sf.paid_paise / 100.0, 2) AS paid_inr,
              sf.status, sf.due_date
       FROM student_fees sf
       JOIN students s ON s.id = sf.student_id
       JOIN fee_structures fs ON fs.id = sf.fee_structure_id
       WHERE sf.school_id = $1 ORDER BY sf.due_date ASC`,
      [schoolId]
    ),
  attendance: (schoolId) =>
    pool.query(
      `SELECT sa.attendance_date, s.scholar_number, s.full_name, sa.status, sa.remarks
       FROM student_attendance sa JOIN students s ON s.id = sa.student_id
       WHERE sa.school_id = $1 ORDER BY sa.attendance_date DESC LIMIT 500`,
      [schoolId]
    ),
  audit: (schoolId) =>
    pool.query(
      `SELECT al.created_at, u.name AS actor, al.entity_type, al.entity_id, al.action, al.ip_address
       FROM audit_logs al LEFT JOIN users u ON u.id = al.actor_user_id
       WHERE al.school_id = $1 ORDER BY al.created_at DESC LIMIT 500`,
      [schoolId]
    ),
};

const toCsv = (rows) => {
  if (!rows.length) return '\uFEFFmessage\nNo records available\n';
  const headers = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))];
  return '\uFEFF' + lines.join('\n');
};

router.get('/exports/:dataset', requireAnyPermission('reports.export', 'reports.view'), async (req, res) => {
  const dataset = String(req.params.dataset);
  const queryFn = EXPORT_QUERIES[dataset];
  if (!queryFn) {
    return res.status(400).json({ success: false, message: 'Unsupported export dataset' });
  }
  const { rows } = await queryFn(req.schoolId);
  await writeAdminAudit({ req, entityType: 'export', entityId: req.schoolId, action: 'export_csv', metadata: { dataset, count: rows.length } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="school-${req.schoolId}-${dataset}.csv"`);
  res.status(200).send(toCsv(rows));
});

// ── School Settings ──
router.get('/settings', requireAnyPermission('settings.view', 'settings.manage', 'rbac.roles.manage'), async (req, res) => {
  const [{ rows: schoolRows }, { rows: settingsRows }] = await Promise.all([
    pool.query(`SELECT id, name, code, email, phone FROM schools WHERE id = $1 LIMIT 1`, [req.schoolId]),
    pool.query(`SELECT * FROM school_settings WHERE school_id = $1 LIMIT 1`, [req.schoolId]),
  ]);
  res.json({
    success: true,
    data: {
      school: schoolRows[0] || null,
      settings: settingsRows[0] || {
        working_days: [1, 2, 3, 4, 5, 6],
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        admission_prefix: 'ADM',
        receipt_prefix: 'RCPT',
        tc_prefix: 'TC',
        low_attendance_threshold: 75,
        school_board: 'CBSE',
        scholar_prefix: 'ADM',
        scholar_separator: '-',
        scholar_include_year: true,
        scholar_padding: 4,
        scholar_next_seq: 1,
        enrollment_prefix: 'ENR',
        enrollment_next_seq: 1,
      },
    },
  });
});

router.put('/settings', requireAnyPermission('settings.manage'), async (req, res) => {
  const body = z.object({
    schoolName: z.string().trim().min(2).max(150).optional(),
    schoolEmail: z.string().trim().email().nullable().optional().or(z.literal('')),
    schoolPhone: z.string().trim().max(20).nullable().optional(),
    timezone: z.string().trim().max(60).optional(),
    admissionPrefix: z.string().trim().max(20).optional(),
    receiptPrefix: z.string().trim().max(20).optional(),
    tcPrefix: z.string().trim().max(20).optional(),
    lowAttendanceThreshold: z.coerce.number().min(1).max(100).optional(),
    workingDays: z.array(z.coerce.number().int().min(1).max(7)).min(1).max(7).optional(),
    schoolBoard: z.string().trim().min(2).max(40).optional(),
    scholarPrefix: z.string().trim().min(1).max(20).optional(),
    scholarSeparator: z.enum(['-', '/', '']).optional(),
    scholarIncludeYear: z.boolean().optional(),
    scholarPadding: z.coerce.number().int().min(2).max(8).optional(),
    scholarNextSeq: z.coerce.number().int().min(1).optional(),
    enrollmentPrefix: z.string().trim().min(1).max(20).optional(),
    enrollmentNextSeq: z.coerce.number().int().min(1).optional(),
  }).parse(req.body);

  if (body.schoolName || Object.hasOwn(body, 'schoolEmail') || Object.hasOwn(body, 'schoolPhone')) {
    await pool.query(
      `UPDATE schools
       SET name = COALESCE($2, name),
           email = CASE WHEN $3::boolean THEN $4 ELSE email END,
           phone = CASE WHEN $5::boolean THEN $6 ELSE phone END
       WHERE id = $1`,
      [
        req.schoolId,
        body.schoolName ?? null,
        Object.hasOwn(body, 'schoolEmail'), body.schoolEmail || null,
        Object.hasOwn(body, 'schoolPhone'), body.schoolPhone ?? null,
      ]
    );
  }

  const effectiveScholarPrefix = body.scholarPrefix ?? body.admissionPrefix ?? null;
  const effectiveAdmPrefix = body.admissionPrefix ?? body.scholarPrefix ?? null;

  const { rows } = await pool.query(
    `INSERT INTO school_settings
      (school_id, working_days, timezone, admission_prefix, receipt_prefix, tc_prefix, low_attendance_threshold,
       school_board, scholar_prefix, scholar_separator, scholar_include_year, scholar_padding, scholar_next_seq,
       enrollment_prefix, enrollment_next_seq, updated_by, updated_at)
     VALUES (
       $1, COALESCE($2::smallint[], '{1,2,3,4,5,6}'::smallint[]), COALESCE($3, 'Asia/Kolkata'),
       COALESCE($4, 'ADM'), COALESCE($5, 'RCPT'), COALESCE($6, 'TC'), COALESCE($7, 75),
       COALESCE($8, 'CBSE'), COALESCE($9, 'ADM'), COALESCE($10, '-'), COALESCE($11, TRUE),
       COALESCE($12, 4), COALESCE($13, 1), COALESCE($14, 'ENR'), COALESCE($15, 1), $16, NOW()
     )
     ON CONFLICT (school_id) DO UPDATE
       SET working_days = COALESCE($2::smallint[], school_settings.working_days),
           timezone = COALESCE($3, school_settings.timezone),
           admission_prefix = COALESCE($4, school_settings.admission_prefix),
           receipt_prefix = COALESCE($5, school_settings.receipt_prefix),
           tc_prefix = COALESCE($6, school_settings.tc_prefix),
           low_attendance_threshold = COALESCE($7, school_settings.low_attendance_threshold),
           school_board = COALESCE($8, school_settings.school_board),
           scholar_prefix = COALESCE($9, school_settings.scholar_prefix),
           scholar_separator = COALESCE($10, school_settings.scholar_separator),
           scholar_include_year = COALESCE($11, school_settings.scholar_include_year),
           scholar_padding = COALESCE($12, school_settings.scholar_padding),
           scholar_next_seq = COALESCE($13, school_settings.scholar_next_seq),
           enrollment_prefix = COALESCE($14, school_settings.enrollment_prefix),
           enrollment_next_seq = COALESCE($15, school_settings.enrollment_next_seq),
           updated_by = $16, updated_at = NOW()
     RETURNING *`,
    [
      req.schoolId,
      body.workingDays ?? null,
      body.timezone ?? null,
      effectiveAdmPrefix,
      body.receiptPrefix ?? null,
      body.tcPrefix ?? null,
      body.lowAttendanceThreshold ?? null,
      body.schoolBoard ?? null,
      effectiveScholarPrefix,
      body.scholarSeparator !== undefined ? body.scholarSeparator : null,
      body.scholarIncludeYear ?? null,
      body.scholarPadding ?? null,
      body.scholarNextSeq ?? null,
      body.enrollmentPrefix ?? null,
      body.enrollmentNextSeq ?? null,
      req.user.id,
    ]
  );

  await writeAdminAudit({ req, entityType: 'school_settings', entityId: req.schoolId, action: 'update', metadata: body });
  res.json({ success: true, data: rows[0] });
});

// ── Role-Permission Matrix Editor ──
const MATRIX_ROLES = ['admin', 'teacher', 'clerk', 'accountant', 'librarian', 'guard', 'driver', 'parent', 'student'];

const buildMatrixPayload = (rows = []) => {
  const overrideMap = new Map(rows.map((r) => [`${r.role}:${r.permission_key}`, Boolean(r.is_allowed)]));
  const matrix = {};
  for (const role of MATRIX_ROLES) {
    matrix[role] = {};
    for (const perm of ADMIN_PERMISSION_CATALOG) {
      const ovKey = `${role}:${perm.key}`;
      matrix[role][perm.key] = overrideMap.has(ovKey)
        ? overrideMap.get(ovKey)
        : role === 'admin'
          ? true
          : Boolean(DEFAULT_ROLE_PERMISSIONS[role]?.[perm.key]);
    }
  }
  return { catalog: ADMIN_PERMISSION_CATALOG, roles: MATRIX_ROLES, matrix };
};

router.get('/permissions-matrix', requireAnyPermission('settings.view', 'settings.manage', 'rbac.roles.manage'), async (req, res) => {
  const { rows } = await pool.query(
    `SELECT role, permission_key, is_allowed FROM school_role_permissions WHERE school_id = $1`,
    [req.schoolId]
  );
  res.json({
    success: true,
    data: buildMatrixPayload(rows),
  });
});

router.put('/permissions-matrix', requireAnyPermission('settings.manage', 'rbac.roles.manage'), async (req, res) => {
  const body = z.object({
    role: z.enum(MATRIX_ROLES),
    permissionKey: z.string().trim().min(2).max(80),
    isAllowed: z.boolean(),
  }).parse(req.body);

  if (!ALL_PERMISSION_KEYS.includes(body.permissionKey)) {
    throw new ApiError(400, `Unsupported permission key: ${body.permissionKey}`);
  }

  // Never allow locking out settings.manage on admin so admin can never lock themselves out
  if (body.role === 'admin' && body.permissionKey === 'settings.manage' && !body.isAllowed) {
    return res.status(400).json({ success: false, message: 'Cannot revoke settings.manage from School Admin' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO school_role_permissions (school_id, role, permission_key, is_allowed, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (school_id, role, permission_key) DO UPDATE
         SET is_allowed = EXCLUDED.is_allowed, updated_by = EXCLUDED.updated_by, updated_at = NOW()
       RETURNING *`,
      [req.schoolId, body.role, body.permissionKey, body.isAllowed, req.user.id]
    );
    await writeAdminAudit(
      {
        req,
        entityType: 'role_permission',
        entityId: Number(rows[0].id),
        action: 'update_permission',
        metadata: {
          role: body.role,
          permissionKey: body.permissionKey,
          isAllowed: body.isAllowed,
        },
      },
      client
    );
    const { rows: allRows } = await client.query(
      `SELECT role, permission_key, is_allowed FROM school_role_permissions WHERE school_id = $1`,
      [req.schoolId]
    );
    await client.query('COMMIT');
    res.json({
      success: true,
      data: {
        updated: rows[0],
        ...buildMatrixPayload(allRows),
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

export default router;
