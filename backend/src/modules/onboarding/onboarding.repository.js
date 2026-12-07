import { pool } from '../../config/db.js';
import { assertSchoolSeatLimitTx } from '../../middlewares/license.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';
import { consumeVerifiedOtp } from '../otp/otp.service.js';

const findOrCreateGlobalUserTx = async (client, { name, email, phone }) => {
  const byPhone = phone
    ? (await client.query(`SELECT id, email, phone FROM users WHERE phone = $1`, [phone])).rows[0]
    : null;
  const byEmail = email
    ? (await client.query(`SELECT id, email, phone FROM users WHERE LOWER(email) = $1`, [email])).rows[0]
    : null;

  if (byPhone && byEmail && byPhone.id !== byEmail.id) {
    throw new ApiError(409, 'Phone and email belong to different existing accounts');
  }

  const existing = byPhone || byEmail;
  if (existing) {
    // Backfill missing email/phone onto existing global account if unoccupied
    if ((email && !existing.email) || (phone && !existing.phone)) {
      await client.query(
        `UPDATE users
         SET email = COALESCE(email, $2),
             phone = COALESCE(phone, $3)
         WHERE id = $1`,
        [existing.id, email || null, phone || null]
      );
    }
    return existing.id;
  }

  const inserted = await client.query(
    `INSERT INTO users (name, email, phone, is_active)
     VALUES ($1, $2, $3, TRUE)
     RETURNING id`,
    [name, email || null, phone || null]
  );
  return inserted.rows[0].id;
};

const assignSchoolRoleTx = async (client, { userId, schoolId, role }) => {
  await client.query(
    `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
     VALUES ($1, $2, $3, TRUE)
     ON CONFLICT (user_id, school_id, role)
     DO UPDATE SET is_active = TRUE`,
    [userId, schoolId, role]
  );
};

const generateSchoolCodeTx = async (client, { schoolId, prefix, tableName }) => {
  const schoolRes = await client.query(
    `SELECT code FROM schools WHERE id = $1 FOR UPDATE`,
    [schoolId]
  );
  const school = schoolRes.rows[0];
  if (!school) {
    throw new ApiError(404, 'School not found');
  }

  const countRes = await client.query(
    `SELECT COUNT(*)::int AS total FROM ${tableName} WHERE school_id = $1`,
    [schoolId]
  );
  const nextNumber = countRes.rows[0].total + 1;
  const year = new Date().getFullYear();

  return `${school.code.toUpperCase()}-${prefix}-${year}-${String(nextNumber).padStart(4, '0')}`;
};

export const schoolExists = async (schoolId) => {
  const { rows } = await pool.query(`SELECT id FROM schools WHERE id = $1`, [schoolId]);
  return rows.length > 0;
};

export const createApplicationTx = async ({
  schoolId,
  applicantType,
  applicantName,
  contactPhone,
  contactEmail,
  payload,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `INSERT INTO onboarding_applications (
         school_id, applicant_type, applicant_name, contact_phone, contact_email,
         payload, otp_verified, docs_verified, status
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, FALSE, FALSE, 'pending')
       RETURNING id, school_id, applicant_type, applicant_name, status, otp_verified, docs_verified, created_at`,
      [schoolId, applicantType, applicantName, contactPhone, contactEmail, JSON.stringify(payload)]
    );
    const application = rows[0];

    await recordAuditLog(
      {
        schoolId,
        entityType: 'onboarding_application',
        entityId: application.id,
        action: 'onboarding.submitted',
        metadata: { applicantType },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return application;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findApplicationById = async (applicationId, schoolId) => {
  const { rows } = await pool.query(
    `SELECT * FROM onboarding_applications WHERE id = $1 AND school_id = $2`,
    [applicationId, schoolId]
  );
  return rows[0] || null;
};

export const markApplicationOtpVerifiedTx = async ({
  applicationId,
  schoolId,
  otpId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT id, status, docs_verified
       FROM onboarding_applications
       WHERE id = $1 AND school_id = $2
       FOR UPDATE`,
      [applicationId, schoolId]
    );
    const appRow = lockRes.rows[0];
    if (!appRow) {
      throw new ApiError(404, 'Application not found');
    }
    if (['approved', 'rejected'].includes(appRow.status)) {
      throw new ApiError(409, `Application is already ${appRow.status}`);
    }

    await consumeVerifiedOtp(otpId, client);

    const nextStatus = appRow.docs_verified ? 'verified' : 'pending';
    const { rows } = await client.query(
      `UPDATE onboarding_applications
       SET otp_verified = TRUE,
           status = $2,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, status, otp_verified, docs_verified`,
      [applicationId, nextStatus]
    );

    await recordAuditLog(
      {
        schoolId,
        entityType: 'onboarding_application',
        entityId: applicationId,
        action: 'onboarding.otp_verified',
        metadata: { status: nextStatus },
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

export const markApplicationDocsVerifiedTx = async ({
  applicationId,
  schoolId,
  docsVerified,
  reviewerUserId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT id, status, otp_verified
       FROM onboarding_applications
       WHERE id = $1 AND school_id = $2
       FOR UPDATE`,
      [applicationId, schoolId]
    );
    const appRow = lockRes.rows[0];
    if (!appRow) {
      throw new ApiError(404, 'Application not found');
    }
    if (['approved', 'rejected'].includes(appRow.status)) {
      throw new ApiError(409, `Application is already ${appRow.status}`);
    }

    const nextStatus = docsVerified && appRow.otp_verified ? 'verified' : 'pending';
    const { rows } = await client.query(
      `UPDATE onboarding_applications
       SET docs_verified = $2,
           status = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, status, otp_verified, docs_verified`,
      [applicationId, docsVerified, nextStatus]
    );

    await recordAuditLog(
      {
        schoolId,
        actorUserId: reviewerUserId,
        entityType: 'onboarding_application',
        entityId: applicationId,
        action: 'onboarding.docs_verified',
        metadata: { docsVerified, status: nextStatus },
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

const approveStudentTx = async (client, appRow, schoolId) => {
  const p = appRow.payload || {};
  if (!p.dob || !p.gender || !p.academicYearId || !p.classId) {
    throw new ApiError(400, 'Student application missing required admission fields (dob, gender, academicYearId, classId)');
  }

  const classRes = await client.query(
    `SELECT id, allow_student_login, is_active FROM classes WHERE id = $1 AND school_id = $2`,
    [p.classId, schoolId]
  );
  const targetClass = classRes.rows[0];
  if (!targetClass) {
    throw new ApiError(400, 'Selected class does not belong to this school');
  }
  if (targetClass.is_active === false) {
    throw new ApiError(400, 'Selected class is inactive');
  }

  const yearRes = await client.query(
    `SELECT id FROM academic_years WHERE id = $1 AND school_id = $2`,
    [p.academicYearId, schoolId]
  );
  if (!yearRes.rows[0]) {
    throw new ApiError(400, 'Selected academic year does not belong to this school');
  }

  if (p.sectionId) {
    const secRes = await client.query(
      `SELECT id, is_active FROM sections WHERE id = $1 AND school_id = $2 AND class_id = $3`,
      [p.sectionId, schoolId, p.classId]
    );
    if (!secRes.rows[0]) {
      throw new ApiError(400, 'Selected section does not belong to class in this school');
    }
    if (secRes.rows[0].is_active === false) {
      throw new ApiError(400, 'Selected section is inactive');
    }
  }

  const scholarNumber = await generateSchoolCodeTx(client, {
    schoolId,
    prefix: 'STU',
    tableName: 'students',
  });

  // Feature 3 + Feature 5: Only activate independent student login if class allows it AND a distinct student contact exists
  let studentUserId = null;
  const hasDistinctStudentContact =
    (appRow.contact_phone && appRow.contact_phone !== p.parentPhone) ||
    (appRow.contact_email && appRow.contact_email !== p.parentEmail);

  if (targetClass.allow_student_login && hasDistinctStudentContact) {
    studentUserId = await findOrCreateGlobalUserTx(client, {
      name: appRow.applicant_name,
      email: appRow.contact_email,
      phone: appRow.contact_phone,
    });
    await assignSchoolRoleTx(client, { userId: studentUserId, schoolId, role: 'student' });
  }

  await assertSchoolSeatLimitTx(client, { schoolId, seatType: 'student' });

  const studentRes = await client.query(
    `INSERT INTO students (
       school_id, user_id, scholar_number, full_name, dob, gender, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, 'active')
     RETURNING id`,
    [schoolId, studentUserId, scholarNumber, appRow.applicant_name, p.dob, p.gender]
  );
  const studentId = studentRes.rows[0].id;

  await client.query(
    `INSERT INTO enrollments (
       school_id, student_id, academic_year_id, class_id, section_id, status
     )
     VALUES ($1, $2, $3, $4, $5, 'active')`,
    [schoolId, studentId, p.academicYearId, p.classId, p.sectionId || null]
  );

  if (p.parentPhone || p.parentEmail) {
    const parentUserId = await findOrCreateGlobalUserTx(client, {
      name: p.parentName || `Parent of ${appRow.applicant_name}`,
      email: p.parentEmail || null,
      phone: p.parentPhone || null,
    });
    await assignSchoolRoleTx(client, { userId: parentUserId, schoolId, role: 'parent' });

    const parentRes = await client.query(
      `INSERT INTO parents (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING id`,
      [parentUserId]
    );

    await client.query(
      `INSERT INTO parent_student_relationships (
         parent_id, student_id, relationship, is_primary_contact
       )
       VALUES ($1, $2, $3, TRUE)
       ON CONFLICT (parent_id, student_id) DO NOTHING`,
      [parentRes.rows[0].id, studentId, p.parentRelationship || 'guardian']
    );
  }

  if (p.transferId) {
    await client.query(
      `UPDATE student_transfers
       SET status = 'completed', target_student_id = $2
       WHERE id = $1 AND target_school_id = $3`,
      [p.transferId, studentId, schoolId]
    );
  }

  return {
    createdUserId: studentUserId,
    createdProfileId: studentId,
    generatedCode: scholarNumber,
  };
};

const approveTeacherTx = async (client, appRow, schoolId) => {
  const p = appRow.payload || {};
  const userId = await findOrCreateGlobalUserTx(client, {
    name: appRow.applicant_name,
    email: appRow.contact_email,
    phone: appRow.contact_phone,
  });

  await assignSchoolRoleTx(client, { userId, schoolId, role: 'teacher' });

  const employeeCode = await generateSchoolCodeTx(client, {
    schoolId,
    prefix: 'EMP',
    tableName: 'teachers',
  });

  await assertSchoolSeatLimitTx(client, { schoolId, seatType: 'teacher' });

  const teacherRes = await client.query(
    `INSERT INTO teachers (
       school_id, user_id, employee_code, qualification, specialization, status
     )
     VALUES ($1, $2, $3, $4, $5, 'active')
     RETURNING id`,
    [schoolId, userId, employeeCode, p.qualification || null, p.specialization || null]
  );

  return {
    createdUserId: userId,
    createdProfileId: teacherRes.rows[0].id,
    generatedCode: employeeCode,
  };
};

const approveStaffTx = async (client, appRow, schoolId) => {
  const p = appRow.payload || {};
  const staffType = p.staffType || 'other';
  const loginRoles = ['guard', 'driver'];

  let userId = null;
  if (loginRoles.includes(staffType) || appRow.contact_phone || appRow.contact_email) {
    userId = await findOrCreateGlobalUserTx(client, {
      name: appRow.applicant_name,
      email: appRow.contact_email,
      phone: appRow.contact_phone,
    });
    if (loginRoles.includes(staffType)) {
      await assignSchoolRoleTx(client, { userId, schoolId, role: staffType });
    }
  }

  const employeeCode = await generateSchoolCodeTx(client, {
    schoolId,
    prefix: 'STF',
    tableName: 'staff',
  });

  const staffRes = await client.query(
    `INSERT INTO staff (
       school_id, user_id, full_name, staff_type, employee_code, phone, license_number, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')
     RETURNING id`,
    [
      schoolId,
      userId,
      appRow.applicant_name,
      staffType,
      employeeCode,
      appRow.contact_phone,
      p.licenseNumber || null,
    ]
  );

  return {
    createdUserId: userId,
    createdProfileId: staffRes.rows[0].id,
    generatedCode: employeeCode,
  };
};

export const approveApplicationTx = async ({
  applicationId,
  schoolId,
  reviewerUserId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT * FROM onboarding_applications
       WHERE id = $1 AND school_id = $2
       FOR UPDATE`,
      [applicationId, schoolId]
    );
    const appRow = lockRes.rows[0];
    if (!appRow) {
      throw new ApiError(404, 'Application not found in this school');
    }

    // Idempotency: repeated approval requests return the already-created result cleanly
    if (appRow.status === 'approved') {
      await client.query('COMMIT');
      return {
        alreadyApproved: true,
        applicationId: appRow.id,
        applicantType: appRow.applicant_type,
        generatedCode: appRow.generated_code,
        createdUserId: appRow.created_user_id,
        createdProfileId: appRow.created_profile_id,
      };
    }

    if (appRow.status === 'rejected') {
      throw new ApiError(409, 'Rejected application cannot be approved');
    }

    if (appRow.status !== 'verified' || !appRow.otp_verified || !appRow.docs_verified) {
      throw new ApiError(409, 'Application must be OTP and document verified before approval');
    }

    let created;
    if (appRow.applicant_type === 'student') {
      created = await approveStudentTx(client, appRow, schoolId);
    } else if (appRow.applicant_type === 'teacher') {
      created = await approveTeacherTx(client, appRow, schoolId);
    } else {
      created = await approveStaffTx(client, appRow, schoolId);
    }

    await client.query(
      `UPDATE onboarding_applications
       SET status = 'approved',
           reviewed_by = $2,
           reviewed_at = NOW(),
           created_user_id = $3,
           created_profile_id = $4,
           generated_code = $5,
           updated_at = NOW()
       WHERE id = $1`,
      [
        applicationId,
        reviewerUserId,
        created.createdUserId,
        created.createdProfileId,
        created.generatedCode,
      ]
    );

    await recordAuditLog(
      {
        schoolId,
        actorUserId: reviewerUserId,
        entityType: 'onboarding_application',
        entityId: applicationId,
        action: 'onboarding.approved',
        metadata: {
          applicantType: appRow.applicant_type,
          generatedCode: created.generatedCode,
        },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      alreadyApproved: false,
      applicationId: appRow.id,
      applicantType: appRow.applicant_type,
      ...created,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const rejectApplicationTx = async ({
  applicationId,
  schoolId,
  reviewerUserId,
  rejectionReason,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT id, status FROM onboarding_applications
       WHERE id = $1 AND school_id = $2
       FOR UPDATE`,
      [applicationId, schoolId]
    );
    const appRow = lockRes.rows[0];
    if (!appRow) {
      throw new ApiError(404, 'Application not found in this school');
    }
    if (appRow.status === 'approved') {
      throw new ApiError(409, 'Approved application cannot be rejected');
    }

    const { rows } = await client.query(
      `UPDATE onboarding_applications
       SET status = 'rejected',
           rejection_reason = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, status, rejection_reason, reviewed_at`,
      [applicationId, rejectionReason, reviewerUserId]
    );

    await recordAuditLog(
      {
        schoolId,
        actorUserId: reviewerUserId,
        entityType: 'onboarding_application',
        entityId: applicationId,
        action: 'onboarding.rejected',
        metadata: { rejectionReason },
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

export const resubmitApplicationTx = async ({
  applicationId,
  schoolId,
  payload,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT id, status, payload FROM onboarding_applications
       WHERE id = $1 AND school_id = $2
       FOR UPDATE`,
      [applicationId, schoolId]
    );
    const appRow = lockRes.rows[0];
    if (!appRow) {
      throw new ApiError(404, 'Application not found in this school');
    }
    if (appRow.status !== 'rejected') {
      throw new ApiError(409, 'Only rejected applications can be resubmitted');
    }

    const mergedPayload = { ...(appRow.payload || {}), ...(payload || {}) };
    const { rows } = await client.query(
      `UPDATE onboarding_applications
       SET status = 'pending',
           rejection_reason = NULL,
           docs_verified = FALSE,
           payload = $2::jsonb,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, status, otp_verified, docs_verified`,
      [applicationId, JSON.stringify(mergedPayload)]
    );

    await recordAuditLog(
      {
        schoolId,
        entityType: 'onboarding_application',
        entityId: applicationId,
        action: 'onboarding.resubmitted',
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
