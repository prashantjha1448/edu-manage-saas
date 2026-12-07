import { pool } from '../../config/db.js';
import { assertSchoolSeatLimitTx } from '../../middlewares/license.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';

export const getSchoolDashboardStats = async (
  schoolId,
  {
    academicYearId = null,
    classId = null,
    date = null,
    licenseFeatures = null,
    permissions = null,
  } = {}
) => {
  const targetDate = date || new Date().toISOString().slice(0, 10);
  const ayId = academicYearId ? Number(academicYearId) : null;
  const clsId = classId ? Number(classId) : null;

  const hasPerm = (...keys) =>
    !permissions || keys.some((k) => Boolean(permissions[k]));
  const hasFeature = (mod) =>
    !licenseFeatures || licenseFeatures[mod] === true;

  const showAdmissions =
    hasFeature('admissions') && hasPerm('admissions.view', 'admissions.manage', 'dashboard.view');
  const showAttendance =
    hasFeature('attendance') && hasPerm('attendance.view', 'attendance.manage', 'dashboard.view');
  const showAcademics =
    hasFeature('academics') &&
    hasPerm('academics.view', 'academics.manage', 'exams.view', 'exams.manage', 'dashboard.view');
  const showFinance =
    hasFeature('fees') &&
    hasPerm('finance.view', 'fees.manage', 'finance.fees.collect', 'finance.reports.view');
  const showLibrary =
    hasFeature('library') && hasPerm('library.view', 'extras.manage', 'dashboard.view');
  const showTransport =
    hasFeature('transport') && hasPerm('transport.view', 'transport.manage', 'dashboard.view');
  const showInventory =
    hasFeature('inventory') && hasPerm('inventory.view', 'extras.manage', 'dashboard.view');

  const studentScopeSql =
    ayId || clsId
      ? `AND EXISTS (
           SELECT 1 FROM enrollments en
           WHERE en.student_id = s.id AND en.school_id = s.school_id AND en.status = 'active'
             AND ($2::int IS NULL OR en.academic_year_id = $2)
             AND ($3::int IS NULL OR en.class_id = $3)
         )`
      : '';

  const [
    filterYearsRes,
    filterClassesRes,
    studentsRes,
    teachersRes,
    staffRes,
    classesCountRes,
    appsRes,
    enquiriesRes,
    studentAttRes,
    empAttRes,
    leavesRes,
    examsRes,
    marksRes,
    classSubjRes,
    feesRes,
    todayPayRes,
    expensesRes,
    libraryRes,
    transportRes,
    inventoryRes,
    noticesRes,
    auditRes,
    recentAppsRes,
    recentPaysRes,
    pendingAdminsRes,
  ] = await Promise.all([
    pool.query(
      `SELECT id, name, is_current, status
       FROM academic_years WHERE school_id = $1
       ORDER BY is_current DESC, start_date DESC`,
      [schoolId]
    ),
    pool.query(
      `SELECT id, name, display_order
       FROM classes WHERE school_id = $1 AND is_active = TRUE
       ORDER BY display_order ASC, name ASC`,
      [schoolId]
    ),
    ayId || clsId
      ? pool.query(
          `SELECT COUNT(*) FILTER (WHERE s.status = 'active')::int AS active_students,
                  COUNT(*)::int AS total_students
           FROM students s
           WHERE s.school_id = $1 ${studentScopeSql}`,
          [schoolId, ayId, clsId]
        )
      : pool.query(
          `SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS active_students,
                  COUNT(*)::int AS total_students
           FROM students WHERE school_id = $1`,
          [schoolId]
        ),
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS active_teachers
       FROM teachers WHERE school_id = $1`,
      [schoolId]
    ),
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS active_staff
       FROM staff WHERE school_id = $1`,
      [schoolId]
    ),
    pool.query(
      `SELECT (SELECT COUNT(*)::int FROM classes WHERE school_id = $1 AND is_active = TRUE) AS active_classes,
              (SELECT COUNT(*)::int FROM sections WHERE school_id = $1 AND is_active = TRUE
               ${clsId ? 'AND class_id = $2' : ''}) AS active_sections`,
      clsId ? [schoolId, clsId] : [schoolId]
    ),
    pool.query(
      `SELECT status, COUNT(*)::int AS count
       FROM onboarding_applications
       WHERE school_id = $1
       GROUP BY status`,
      [schoolId]
    ),
    showAdmissions
      ? pool.query(
          `SELECT COUNT(*) FILTER (WHERE status IN ('new', 'contacted', 'visited'))::int AS open_enquiries,
                  COUNT(*)::int AS total_enquiries
           FROM admission_enquiries WHERE school_id = $1`,
          [schoolId]
        )
      : Promise.resolve({ rows: [{ open_enquiries: 0, total_enquiries: 0 }] }),
    showAttendance
      ? pool.query(
          `SELECT COUNT(*) FILTER (WHERE sa.status = 'present')::int AS present,
                  COUNT(*) FILTER (WHERE sa.status = 'absent')::int AS absent,
                  COUNT(*) FILTER (WHERE sa.status = 'late')::int AS late,
                  COUNT(*) FILTER (WHERE sa.status = 'excused')::int AS excused,
                  COUNT(*)::int AS total_marked
           FROM student_attendance sa
           LEFT JOIN enrollments en ON en.id = sa.enrollment_id
           WHERE sa.school_id = $1
             AND sa.attendance_date = $2::date
             AND ($3::int IS NULL OR en.academic_year_id = $3)
             AND ($4::int IS NULL OR en.class_id = $4)`,
          [schoolId, targetDate, ayId, clsId]
        )
      : Promise.resolve({ rows: [null] }),
    showAttendance
      ? pool.query(
          `SELECT COUNT(*) FILTER (WHERE status = 'present')::int AS present,
                  COUNT(*) FILTER (WHERE status = 'absent')::int AS absent,
                  COUNT(*) FILTER (WHERE status = 'late')::int AS late,
                  COUNT(*) FILTER (WHERE status = 'half_day')::int AS half_day,
                  COUNT(*)::int AS total_marked
           FROM employee_attendance
           WHERE school_id = $1 AND attendance_date = $2::date`,
          [schoolId, targetDate]
        )
      : Promise.resolve({ rows: [null] }),
    showAttendance
      ? pool.query(
          `SELECT COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_leaves
           FROM leaves WHERE school_id = $1`,
          [schoolId]
        )
      : Promise.resolve({ rows: [{ pending_leaves: 0 }] }),
    showAcademics
      ? pool.query(
          `SELECT id, name, exam_type, start_date, end_date, is_published
           FROM exams
           WHERE school_id = $1
             AND ($2::int IS NULL OR academic_year_id = $2)
           ORDER BY start_date DESC
           LIMIT 5`,
          [schoolId, ayId]
        )
      : Promise.resolve({ rows: [] }),
    showAcademics
      ? pool.query(
          `SELECT COUNT(m.id)::int AS marks_entered
           FROM marks m
           JOIN exams ex ON ex.id = m.exam_id
           WHERE ex.school_id = $1 AND ($2::int IS NULL OR ex.academic_year_id = $2)`,
          [schoolId, ayId]
        )
      : Promise.resolve({ rows: [{ marks_entered: 0 }] }),
    showAcademics
      ? pool.query(
          `SELECT COUNT(*)::int AS mapped_subjects
           FROM class_subjects
           WHERE school_id = $1
             AND ($2::int IS NULL OR academic_year_id = $2)
             AND ($3::int IS NULL OR class_id = $3)`,
          [schoolId, ayId, clsId]
        )
      : Promise.resolve({ rows: [{ mapped_subjects: 0 }] }),
    showFinance
      ? pool.query(
          `SELECT COALESCE(SUM(sf.paid_paise), 0)::bigint AS collected_paise,
                  COALESCE(SUM(sf.base_amount_paise - sf.discount_paise + sf.late_fee_paise - sf.paid_paise), 0)::bigint AS pending_paise,
                  COALESCE(SUM(sf.base_amount_paise - sf.discount_paise + sf.late_fee_paise), 0)::bigint AS billed_paise,
                  COUNT(*) FILTER (WHERE sf.status IN ('pending', 'partial'))::int AS open_invoices
           FROM student_fees sf
           JOIN fee_structures fs ON fs.id = sf.fee_structure_id
           WHERE sf.school_id = $1
             AND sf.status IN ('pending', 'partial', 'paid')
             AND ($2::int IS NULL OR fs.academic_year_id = $2)
             AND ($3::int IS NULL OR fs.class_id = $3)`,
          [schoolId, ayId, clsId]
        )
      : Promise.resolve({ rows: [null] }),
    showFinance
      ? pool.query(
          `SELECT COALESCE(SUM(amount_paise), 0)::bigint AS today_collected_paise
           FROM payments
           WHERE school_id = $1 AND status = 'captured'
             AND COALESCE(paid_at, created_at)::date = $2::date`,
          [schoolId, targetDate]
        )
      : Promise.resolve({ rows: [{ today_collected_paise: 0 }] }),
    showFinance
      ? pool.query(
          `SELECT COALESCE(SUM(amount_paise), 0)::bigint AS total_expenses_paise
           FROM school_expenses WHERE school_id = $1`,
          [schoolId]
        )
      : Promise.resolve({ rows: [{ total_expenses_paise: 0 }] }),
    showLibrary
      ? pool.query(
          `SELECT (SELECT COUNT(*)::int FROM library_books WHERE school_id = $1) AS total_titles,
                  (SELECT COALESCE(SUM(available_copies), 0)::int FROM library_books WHERE school_id = $1) AS available_copies,
                  (SELECT COUNT(*)::int FROM library_issues WHERE school_id = $1 AND status = 'issued') AS active_issues,
                  (SELECT COUNT(*)::int FROM library_issues WHERE school_id = $1 AND status = 'issued' AND due_date < $2::date) AS overdue_issues`,
          [schoolId, targetDate]
        )
      : Promise.resolve({ rows: [null] }),
    showTransport
      ? pool.query(
          `SELECT COUNT(*) FILTER (WHERE is_active = TRUE)::int AS active_routes
           FROM bus_routes WHERE school_id = $1`,
          [schoolId]
        )
      : Promise.resolve({ rows: [null] }),
    showInventory
      ? pool.query(
          `SELECT COUNT(*)::int AS total_items,
                  COUNT(*) FILTER (WHERE quantity <= reorder_level)::int AS low_stock_items
           FROM inventory_items WHERE school_id = $1`,
          [schoolId]
        )
      : Promise.resolve({ rows: [null] }),
    hasFeature('notifications')
      ? pool.query(
          `SELECT COUNT(*)::int AS total_notices FROM school_notices WHERE school_id = $1`,
          [schoolId]
        )
      : Promise.resolve({ rows: [{ total_notices: 0 }] }),
    pool.query(
      `SELECT al.id, al.entity_type, al.entity_id, al.action, al.metadata, al.created_at,
              u.name AS actor_name
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       WHERE al.school_id = $1
       ORDER BY al.created_at DESC
       LIMIT 8`,
      [schoolId]
    ),
    showAdmissions
      ? pool.query(
          `SELECT id, applicant_type, applicant_name, status, generated_code, created_at
           FROM onboarding_applications
           WHERE school_id = $1
           ORDER BY created_at DESC
           LIMIT 5`,
          [schoolId]
        )
      : Promise.resolve({ rows: [] }),
    showFinance
      ? pool.query(
          `SELECT p.id, p.amount_paise, p.payment_mode, COALESCE(p.paid_at, p.created_at) AS paid_at,
                  s.full_name AS student_name, s.scholar_number
           FROM payments p
           JOIN students s ON s.id = p.student_id
           WHERE p.school_id = $1 AND p.status = 'captured'
           ORDER BY COALESCE(p.paid_at, p.created_at) DESC
           LIMIT 5`,
          [schoolId]
        )
      : Promise.resolve({ rows: [] }),
    pool.query(
      `SELECT COUNT(*)::int AS pending_admin_verifications
       FROM user_school_role_assignments usra
       JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
       WHERE usra.school_id = $1
         AND usra.is_active = TRUE
         AND sr.code = 'admin'
         AND usra.principal_verified = FALSE`,
      [schoolId]
    ).catch(() => ({ rows: [{ pending_admin_verifications: 0 }] })),
  ]);

  const applicationsByStatus = { pending: 0, verified: 0, approved: 0, rejected: 0 };
  for (const row of appsRes.rows) {
    applicationsByStatus[row.status] = row.count;
  }

  const feesRow = feesRes.rows[0];
  const feesSummary = showFinance && feesRow
    ? {
        collectedPaise: Number(feesRow.collected_paise || 0),
        pendingPaise: Number(feesRow.pending_paise || 0),
        billedPaise: Number(feesRow.billed_paise || 0),
        openInvoices: Number(feesRow.open_invoices || 0),
        todayCollectedPaise: Number(todayPayRes.rows[0]?.today_collected_paise || 0),
        totalExpensesPaise: Number(expensesRes.rows[0]?.total_expenses_paise || 0),
      }
    : null;

  return {
    selectedFilters: {
      academicYearId: ayId,
      classId: clsId,
      date: targetDate,
    },
    filterOptions: {
      academicYears: filterYearsRes.rows,
      classes: filterClassesRes.rows,
    },
    students: studentsRes.rows[0],
    teachers: teachersRes.rows[0],
    staff: staffRes.rows[0],
    applications: applicationsByStatus,
    fees: feesSummary
      ? { collectedPaise: feesSummary.collectedPaise, pendingPaise: feesSummary.pendingPaise }
      : null,
    schoolOverview: {
      activeStudents: Number(studentsRes.rows[0]?.active_students || 0),
      totalStudents: Number(studentsRes.rows[0]?.total_students || 0),
      activeTeachers: Number(teachersRes.rows[0]?.active_teachers || 0),
      activeStaff: Number(staffRes.rows[0]?.active_staff || 0),
      activeClasses: Number(classesCountRes.rows[0]?.active_classes || 0),
      activeSections: Number(classesCountRes.rows[0]?.active_sections || 0),
      pendingAdmissions: applicationsByStatus.pending + applicationsByStatus.verified,
      openEnquiries: showAdmissions ? Number(enquiriesRes.rows[0]?.open_enquiries || 0) : null,
      applicationsByStatus,
    },
    attendanceOverview: showAttendance
      ? {
          date: targetDate,
          students: studentAttRes.rows[0] || {
            present: 0,
            absent: 0,
            late: 0,
            excused: 0,
            total_marked: 0,
          },
          employees: empAttRes.rows[0] || {
            present: 0,
            absent: 0,
            late: 0,
            half_day: 0,
            total_marked: 0,
          },
          pendingLeaves: Number(leavesRes.rows[0]?.pending_leaves || 0),
        }
      : null,
    academicOverview: showAcademics
      ? {
          recentExams: examsRes.rows,
          marksEnteredCount: Number(marksRes.rows[0]?.marks_entered || 0),
          mappedSubjectsCount: Number(classSubjRes.rows[0]?.mapped_subjects || 0),
        }
      : null,
    financeOverview: feesSummary,
    operationsOverview: {
      library: showLibrary ? libraryRes.rows[0] : null,
      transport: showTransport ? transportRes.rows[0] : null,
      inventory: showInventory ? inventoryRes.rows[0] : null,
      noticesCount: hasFeature('notifications') ? Number(noticesRes.rows[0]?.total_notices || 0) : null,
    },
    recentActivity: {
      auditEvents: auditRes.rows,
      recentAdmissions: recentAppsRes.rows,
      recentPayments: showFinance ? recentPaysRes.rows : [],
      pendingAdminVerifications: Number(pendingAdminsRes.rows[0]?.pending_admin_verifications || 0),
    },
  };
};

export const listOnboardingApplications = async ({
  schoolId,
  status = null,
  applicantType = null,
  limit = 20,
  offset = 0,
}) => {
  const { rows } = await pool.query(
    `SELECT id, applicant_type, applicant_name, contact_phone, contact_email,
            otp_verified, docs_verified, status, rejection_reason, generated_code,
            created_at, updated_at
     FROM onboarding_applications
     WHERE school_id = $1
       AND ($2::text IS NULL OR status = $2)
       AND ($3::text IS NULL OR applicant_type = $3)
     ORDER BY created_at DESC
     LIMIT $4 OFFSET $5`,
    [schoolId, status, applicantType, limit, offset]
  );
  return rows;
};

export const listSchoolStudents = async ({
  schoolId,
  status = null,
  search = null,
  classId = null,
  sectionId = null,
  limit = 20,
  offset = 0,
}) => {
  const pattern = search ? `%${search.trim()}%` : null;
  const { rows } = await pool.query(
    `SELECT s.id, s.scholar_number, s.legacy_scholar_number, s.full_name, s.dob, s.gender,
            s.admission_date, s.photo_url, s.photo_public_id, s.status, s.user_id,
            u.email, u.phone,
            e.class_id, e.section_id, e.academic_year_id, e.enrollment_number,
            c.name AS class_name, sec.name AS section_name, e.roll_number,
            COALESCE(
              (
                SELECT json_agg(json_build_object(
                  'id', p.id, 'fullName', pu.name, 'phone', pu.phone, 'email', pu.email, 'relationship', psr.relationship
                ))
                FROM parent_student_relationships psr
                JOIN parents p ON p.id = psr.parent_id
                JOIN users pu ON pu.id = p.user_id
                WHERE psr.student_id = s.id
              ),
              '[]'::json
            ) AS parents
     FROM students s
     LEFT JOIN users u ON u.id = s.user_id
     LEFT JOIN enrollments e
       ON e.student_id = s.id AND e.school_id = s.school_id AND e.status = 'active'
     LEFT JOIN classes c ON c.id = e.class_id
     LEFT JOIN sections sec ON sec.id = e.section_id
     WHERE s.school_id = $1
       AND ($2::text IS NULL OR s.status = $2)
       AND ($3::text IS NULL OR s.full_name ILIKE $3 OR s.scholar_number ILIKE $3 OR COALESCE(s.legacy_scholar_number, '') ILIKE $3 OR COALESCE(e.enrollment_number, '') ILIKE $3)
       AND ($4::int IS NULL OR e.class_id = $4)
       AND ($5::int IS NULL OR e.section_id = $5)
     ORDER BY s.id DESC
     LIMIT $6 OFFSET $7`,
    [schoolId, status, pattern, classId, sectionId, limit, offset]
  );
  return rows;
};

export const updateSchoolStudentTx = async ({
  schoolId,
  studentId,
  fullName,
  status,
  actorUserId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE students
       SET full_name = COALESCE($3, full_name),
           status = COALESCE($4, status)
       WHERE id = $1 AND school_id = $2
       RETURNING id, school_id, user_id, scholar_number, full_name, status`,
      [studentId, schoolId, fullName ?? null, status ?? null]
    );
    const updated = rows[0];
    if (!updated) {
      throw new ApiError(404, 'Student not found in this school');
    }

    if (status && ['transferred', 'graduated', 'dropped'].includes(status) && updated.user_id) {
      await client.query(
        `UPDATE user_school_roles
         SET is_active = FALSE
         WHERE user_id = $1 AND school_id = $2 AND role = 'student'`,
        [updated.user_id, schoolId]
      );
    }

    await recordAuditLog(
      {
        schoolId,
        actorUserId,
        entityType: 'student',
        entityId: studentId,
        action: 'admin.student_updated',
        metadata: { fullName, status },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const listSchoolTeachers = async ({ schoolId, status = null, limit = 20, offset = 0 }) => {
  const { rows } = await pool.query(
    `SELECT t.id, t.user_id, t.employee_code, t.qualification, t.specialization,
            t.joining_date, t.status, t.bio, u.name, u.email, u.phone
     FROM teachers t
     JOIN users u ON u.id = t.user_id
     WHERE t.school_id = $1
       AND ($2::text IS NULL OR t.status = $2)
     ORDER BY u.name ASC
     LIMIT $3 OFFSET $4`,
    [schoolId, status, limit, offset]
  );
  return rows;
};

export const updateSchoolTeacherTx = async ({
  schoolId,
  teacherId,
  qualification,
  specialization,
  status,
  actorUserId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE teachers
       SET qualification = COALESCE($3, qualification),
           specialization = COALESCE($4, specialization),
           status = COALESCE($5, status)
       WHERE id = $1 AND school_id = $2
       RETURNING id, school_id, user_id, employee_code, qualification, specialization, status`,
      [teacherId, schoolId, qualification ?? null, specialization ?? null, status ?? null]
    );
    const updated = rows[0];
    if (!updated) {
      throw new ApiError(404, 'Teacher not found in this school');
    }

    if (status === 'resigned') {
      await client.query(
        `UPDATE user_school_roles
         SET is_active = FALSE
         WHERE user_id = $1 AND school_id = $2 AND role = 'teacher'`,
        [updated.user_id, schoolId]
      );
    } else if (status === 'active') {
      await client.query(
        `UPDATE user_school_roles
         SET is_active = TRUE
         WHERE user_id = $1 AND school_id = $2 AND role = 'teacher'`,
        [updated.user_id, schoolId]
      );
    }

    await recordAuditLog(
      {
        schoolId,
        actorUserId,
        entityType: 'teacher',
        entityId: teacherId,
        action: 'admin.teacher_updated',
        metadata: { qualification, specialization, status },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const listSchoolStaff = async ({
  schoolId,
  staffType = null,
  status = null,
  limit = 20,
  offset = 0,
}) => {
  const { rows } = await pool.query(
    `SELECT id, user_id, full_name, staff_type, employee_code, phone, license_number,
            joining_date, status
     FROM staff
     WHERE school_id = $1
       AND ($2::text IS NULL OR staff_type = $2)
       AND ($3::text IS NULL OR status = $3)
     ORDER BY full_name ASC
     LIMIT $4 OFFSET $5`,
    [schoolId, staffType, status, limit, offset]
  );
  return rows;
};

export const updateSchoolStaffTx = async ({
  schoolId,
  staffId,
  phone,
  licenseNumber,
  status,
  actorUserId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE staff
       SET phone = COALESCE($3, phone),
           license_number = COALESCE($4, license_number),
           status = COALESCE($5, status)
       WHERE id = $1 AND school_id = $2
       RETURNING id, school_id, user_id, full_name, staff_type, employee_code, phone, license_number, status`,
      [staffId, schoolId, phone ?? null, licenseNumber ?? null, status ?? null]
    );
    const updated = rows[0];
    if (!updated) {
      throw new ApiError(404, 'Staff member not found in this school');
    }

    if (status === 'resigned' && updated.user_id && ['guard', 'driver'].includes(updated.staff_type)) {
      await client.query(
        `UPDATE user_school_roles
         SET is_active = FALSE
         WHERE user_id = $1 AND school_id = $2 AND role = $3`,
        [updated.user_id, schoolId, updated.staff_type]
      );
    }

    await recordAuditLog(
      {
        schoolId,
        actorUserId,
        entityType: 'staff',
        entityId: staffId,
        action: 'admin.staff_updated',
        metadata: { status },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const setMemberSchoolRoleTx = async ({
  schoolId,
  targetUserId,
  role,
  isActive,
  actorUserId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query(`SELECT id FROM users WHERE id = $1`, [targetUserId]);
    if (!userRes.rows[0]) {
      throw new ApiError(404, 'User not found');
    }

    if (role === 'admin' && isActive) {
      await assertSchoolSeatLimitTx(client, { schoolId, seatType: 'admin', targetUserId });
    }

    const { rows } = await client.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, school_id, role)
       DO UPDATE SET is_active = EXCLUDED.is_active
       RETURNING id, user_id, school_id, role, is_active`,
      [targetUserId, schoolId, role, isActive]
    );

    await recordAuditLog(
      {
        schoolId,
        actorUserId,
        entityType: 'user_school_role',
        entityId: rows[0].id,
        action: 'admin.role_updated',
        metadata: { targetUserId, role, isActive },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const listSchoolAuditLogs = async ({
  schoolId,
  action = null,
  severity = null,
  entityType = null,
  actorUserId = null,
  search = null,
  dateFrom = null,
  dateTo = null,
  limit = 50,
  offset = 0,
}) => {
  const params = [schoolId];
  const where = ['al.school_id = $1'];

  if (action) {
    params.push(action);
    where.push(`al.action = $${params.length}`);
  }
  if (severity) {
    params.push(severity);
    where.push(`al.severity = $${params.length}`);
  }
  if (entityType) {
    params.push(entityType);
    where.push(`al.entity_type = $${params.length}`);
  }
  if (actorUserId) {
    params.push(actorUserId);
    where.push(`al.actor_user_id = $${params.length}`);
  }
  if (dateFrom) {
    params.push(dateFrom);
    where.push(`al.created_at::date >= $${params.length}::date`);
  }
  if (dateTo) {
    params.push(dateTo);
    where.push(`al.created_at::date <= $${params.length}::date`);
  }
  if (search) {
    params.push(`%${search}%`);
    where.push(
      `(al.action ILIKE $${params.length} OR al.entity_type ILIKE $${params.length} OR COALESCE(al.summary, '') ILIKE $${params.length} OR COALESCE(u.name, '') ILIKE $${params.length} OR COALESCE(u.email, '') ILIKE $${params.length})`
    );
  }

  const whereSql = where.join(' AND ');

  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       WHERE ${whereSql}`,
      params
    ),
    pool.query(
      `SELECT al.id, al.actor_user_id, u.name AS actor_name, u.email AS actor_email,
              COALESCE(
                (SELECT string_agg(role_label, ', ') FROM (
                  SELECT COALESCE(sr.name, usr.role) AS role_label
                  FROM user_school_roles usr
                  LEFT JOIN school_roles sr ON sr.school_id = usr.school_id AND sr.code = usr.role
                  WHERE usr.user_id = al.actor_user_id AND usr.school_id = al.school_id AND usr.is_active = TRUE
                  UNION
                  SELECT sr.name AS role_label
                  FROM user_school_role_assignments usra
                  JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
                  WHERE usra.user_id = al.actor_user_id AND usra.school_id = al.school_id AND usra.is_active = TRUE
                ) r_sub),
                'system'
              ) AS actor_role,
              al.severity, al.entity_type, al.entity_id,
              al.action, COALESCE(al.summary, al.action || ' on ' || al.entity_type || ' #' || al.entity_id) AS summary,
              al.metadata, al.ip_address, al.created_at
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       WHERE ${whereSql}
       ORDER BY al.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);

  return { items: rows, total: Number(countRows[0]?.total || 0) };
};

export const getSchoolAuditLogDetail = async ({ schoolId, logId }) => {
  const { rows } = await pool.query(
    `SELECT al.id, al.school_id, al.actor_user_id, u.name AS actor_name, u.email AS actor_email,
            u.phone AS actor_phone,
            COALESCE(
              (SELECT string_agg(role_label, ', ') FROM (
                SELECT COALESCE(sr.name, usr.role) AS role_label
                FROM user_school_roles usr
                LEFT JOIN school_roles sr ON sr.school_id = usr.school_id AND sr.code = usr.role
                WHERE usr.user_id = al.actor_user_id AND usr.school_id = al.school_id AND usr.is_active = TRUE
                UNION
                SELECT sr.name AS role_label
                FROM user_school_role_assignments usra
                JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
                WHERE usra.user_id = al.actor_user_id AND usra.school_id = al.school_id AND usra.is_active = TRUE
              ) r_sub),
              'system'
            ) AS actor_role,
            al.severity, al.entity_type, al.entity_id, al.action,
            COALESCE(al.summary, al.action || ' on ' || al.entity_type || ' #' || al.entity_id) AS summary,
            al.metadata, al.ip_address, al.created_at
     FROM audit_logs al
     LEFT JOIN users u ON u.id = al.actor_user_id
     WHERE al.id = $1 AND al.school_id = $2
     LIMIT 1`,
    [logId, schoolId]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Audit log entry not found in this school');
  }
  return rows[0];
};
