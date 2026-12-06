import { pool } from '../../config/db.js';
import { assertSchoolSeatLimitTx } from '../../middlewares/license.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';

export const getSchoolDashboardStats = async (schoolId) => {
  const [studentsRes, teachersRes, staffRes, appsRes, feesRes] = await Promise.all([
    pool.query(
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
      `SELECT status, COUNT(*)::int AS count
       FROM onboarding_applications
       WHERE school_id = $1
       GROUP BY status`,
      [schoolId]
    ),
    pool.query(
      `SELECT COALESCE(SUM(paid_paise), 0)::bigint AS collected_paise,
              COALESCE(SUM(base_amount_paise - discount_paise + late_fee_paise - paid_paise), 0)::bigint AS pending_paise
       FROM student_fees
       WHERE school_id = $1 AND status IN ('pending', 'partial', 'paid')`,
      [schoolId]
    ),
  ]);

  const applicationsByStatus = { pending: 0, verified: 0, approved: 0, rejected: 0 };
  for (const row of appsRes.rows) {
    applicationsByStatus[row.status] = row.count;
  }

  return {
    students: studentsRes.rows[0],
    teachers: teachersRes.rows[0],
    staff: staffRes.rows[0],
    applications: applicationsByStatus,
    fees: {
      collectedPaise: Number(feesRes.rows[0].collected_paise),
      pendingPaise: Number(feesRes.rows[0].pending_paise),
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
  limit = 20,
  offset = 0,
}) => {
  const pattern = search ? `%${search.trim()}%` : null;
  const { rows } = await pool.query(
    `SELECT s.id, s.scholar_number, s.full_name, s.dob, s.gender, s.status, s.user_id,
            c.name AS class_name, sec.name AS section_name, e.roll_number
     FROM students s
     LEFT JOIN enrollments e
       ON e.student_id = s.id AND e.school_id = s.school_id AND e.status = 'active'
     LEFT JOIN classes c ON c.id = e.class_id
     LEFT JOIN sections sec ON sec.id = e.section_id
     WHERE s.school_id = $1
       AND ($2::text IS NULL OR s.status = $2)
       AND ($3::text IS NULL OR s.full_name ILIKE $3 OR s.scholar_number ILIKE $3)
     ORDER BY s.id DESC
     LIMIT $4 OFFSET $5`,
    [schoolId, status, pattern, limit, offset]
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

export const listSchoolAuditLogs = async ({ schoolId, action = null, limit = 50, offset = 0 }) => {
  const { rows } = await pool.query(
    `SELECT al.id, al.actor_user_id, u.name AS actor_name, al.entity_type, al.entity_id,
            al.action, al.metadata, al.ip_address, al.created_at
     FROM audit_logs al
     LEFT JOIN users u ON u.id = al.actor_user_id
     WHERE al.school_id = $1
       AND ($2::text IS NULL OR al.action = $2)
     ORDER BY al.created_at DESC
     LIMIT $3 OFFSET $4`,
    [schoolId, action, limit, offset]
  );
  return rows;
};
