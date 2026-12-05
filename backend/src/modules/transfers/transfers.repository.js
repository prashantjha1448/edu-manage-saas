import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';
import { consumeVerifiedOtp } from '../otp/otp.service.js';

export const findTransferableStudentByCode = async ({
  sourceSchoolCode,
  scholarNumber,
  dob,
}) => {
  const { rows } = await pool.query(
    `SELECT s.id, s.school_id, s.user_id, s.scholar_number, s.full_name,
            s.dob, s.gender, s.status,
            sc.name AS school_name, sc.code AS school_code,
            c.name AS last_class_name,
            ay.name AS academic_year_name
     FROM students s
     JOIN schools sc ON sc.id = s.school_id
     LEFT JOIN LATERAL (
       SELECT e.class_id, e.academic_year_id
       FROM enrollments e
       WHERE e.student_id = s.id AND e.school_id = s.school_id
       ORDER BY e.enrolled_at DESC
       LIMIT 1
     ) latest_e ON TRUE
     LEFT JOIN classes c ON c.id = latest_e.class_id
     LEFT JOIN academic_years ay ON ay.id = latest_e.academic_year_id
     WHERE UPPER(sc.code) = $1
       AND s.scholar_number = $2
       AND s.dob = $3
       AND s.status IN ('active', 'transferred')
     LIMIT 1`,
    [sourceSchoolCode.trim().toUpperCase(), scholarNumber.trim().toUpperCase(), dob]
  );
  return rows[0] || null;
};

export const findAuthorizedConsentContact = async (sourceStudentId) => {
  const parentRes = await pool.query(
    `SELECT u.id AS user_id, COALESCE(u.phone, u.email) AS contact_identifier,
            u.phone, u.email, 'parent' AS signer_role
     FROM parent_student_relationships psr
     JOIN parents p ON p.id = psr.parent_id
     JOIN users u ON u.id = p.user_id
     WHERE psr.student_id = $1 AND u.is_active = TRUE
     ORDER BY psr.is_primary_contact DESC, psr.id ASC
     LIMIT 1`,
    [sourceStudentId]
  );
  if (parentRes.rows[0]) return parentRes.rows[0];

  const studentRes = await pool.query(
    `SELECT u.id AS user_id, COALESCE(u.phone, u.email) AS contact_identifier,
            u.phone, u.email, 'student' AS signer_role
     FROM students s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND u.is_active = TRUE
     LIMIT 1`,
    [sourceStudentId]
  );
  return studentRes.rows[0] || null;
};

export const isAuthorizedTransferSigner = async (userId, sourceStudentId) => {
  const { rows } = await pool.query(
    `SELECT 1
     FROM students s
     LEFT JOIN parent_student_relationships psr ON psr.student_id = s.id
     LEFT JOIN parents p ON p.id = psr.parent_id
     WHERE s.id = $2 AND (s.user_id = $1 OR p.user_id = $1)
     LIMIT 1`,
    [userId, sourceStudentId]
  );
  return rows.length > 0;
};

export const createTransferRequest = async ({
  sourceSchoolId,
  sourceStudentId,
  targetSchoolId,
  initiatedBy,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `INSERT INTO student_transfers (
         source_school_id, source_student_id, target_school_id, initiated_by, status
       )
       VALUES ($1, $2, $3, $4, 'requested')
       RETURNING id, source_school_id, target_school_id, status, created_at`,
      [sourceSchoolId, sourceStudentId, targetSchoolId, initiatedBy]
    );
    const transfer = rows[0];

    await recordAuditLog(
      {
        schoolId: targetSchoolId,
        actorUserId: initiatedBy,
        entityType: 'student_transfer',
        entityId: transfer.id,
        action: 'transfer.initiated',
        metadata: { sourceSchoolId, sourceStudentId },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return transfer;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findTransferById = async (transferId) => {
  const { rows } = await pool.query(
    `SELECT st.*,
            s.full_name, s.dob, s.gender, s.scholar_number,
            sc.name AS source_school_name, sc.code AS source_school_code,
            c.name AS last_class_name,
            ay.name AS academic_year_name
     FROM student_transfers st
     JOIN students s ON s.id = st.source_student_id
     JOIN schools sc ON sc.id = st.source_school_id
     LEFT JOIN LATERAL (
       SELECT e.class_id, e.academic_year_id
       FROM enrollments e
       WHERE e.student_id = s.id AND e.school_id = s.school_id
       ORDER BY e.enrolled_at DESC
       LIMIT 1
     ) latest_e ON TRUE
     LEFT JOIN classes c ON c.id = latest_e.class_id
     LEFT JOIN academic_years ay ON ay.id = latest_e.academic_year_id
     WHERE st.id = $1`,
    [transferId]
  );
  return rows[0] || null;
};

export const grantTransferConsentTx = async ({
  transferId,
  consentedByUserId,
  sharedSnapshot,
  otpId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT id, target_school_id, status
       FROM student_transfers
       WHERE id = $1
       FOR UPDATE`,
      [transferId]
    );
    const transfer = lockRes.rows[0];
    if (!transfer) {
      throw new ApiError(404, 'Transfer request not found');
    }
    if (transfer.status !== 'requested') {
      throw new ApiError(409, `Transfer request is already ${transfer.status}`);
    }

    await consumeVerifiedOtp(otpId, client);

    const { rows } = await client.query(
      `UPDATE student_transfers
       SET otp_verified = TRUE,
           consented_by_user_id = $2,
           consent_granted_at = NOW(),
           shared_snapshot = $3::jsonb,
           status = 'consented'
       WHERE id = $1
       RETURNING id, source_school_id, target_school_id, status, otp_verified, consent_granted_at, shared_snapshot`,
      [transferId, consentedByUserId, JSON.stringify(sharedSnapshot)]
    );

    await recordAuditLog(
      {
        schoolId: transfer.target_school_id,
        actorUserId: consentedByUserId,
        entityType: 'student_transfer',
        entityId: transferId,
        action: 'transfer.consent_granted',
        metadata: { sharedFields: Object.keys(sharedSnapshot) },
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

export const importConsentedTransferTx = async ({
  transferId,
  targetSchoolId,
  actorUserId,
  contactPhone = null,
  contactEmail = null,
  extraAdmissionFields = {},
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lockRes = await client.query(
      `SELECT id, source_school_id, source_student_id, target_school_id, status, otp_verified, shared_snapshot
       FROM student_transfers
       WHERE id = $1 AND target_school_id = $2
       FOR UPDATE`,
      [transferId, targetSchoolId]
    );
    const transfer = lockRes.rows[0];
    if (!transfer) {
      throw new ApiError(404, 'Transfer request not found for this school');
    }
    if (!transfer.otp_verified || transfer.status !== 'consented' || !transfer.shared_snapshot) {
      throw new ApiError(409, 'Transfer must be consented before importing');
    }

    const snapshot = transfer.shared_snapshot;
    const prefilledPayload = {
      ...extraAdmissionFields,
      fullName: snapshot.fullName,
      dob: snapshot.dob,
      gender: snapshot.gender,
      previousSchoolName: snapshot.previousSchoolName,
      previousSchoolCode: snapshot.previousSchoolCode,
      lastClassName: snapshot.lastClassName,
      transferId: transfer.id,
      sourceStudentId: transfer.source_student_id,
    };

    const appRes = await client.query(
      `INSERT INTO onboarding_applications (
         school_id, applicant_type, applicant_name, contact_phone, contact_email,
         payload, otp_verified, docs_verified, status
       )
       VALUES ($1, 'student', $2, $3, $4, $5::jsonb, TRUE, FALSE, 'pending')
       RETURNING id, school_id, applicant_type, applicant_name, status, created_at`,
      [
        targetSchoolId,
        snapshot.fullName,
        contactPhone,
        contactEmail,
        JSON.stringify(prefilledPayload),
      ]
    );
    const application = appRes.rows[0];

    await client.query(
      `UPDATE student_transfers
       SET status = 'imported', target_application_id = $2
       WHERE id = $1`,
      [transferId, application.id]
    );

    await recordAuditLog(
      {
        schoolId: targetSchoolId,
        actorUserId,
        entityType: 'student_transfer',
        entityId: transferId,
        action: 'transfer.imported_to_application',
        metadata: { applicationId: application.id },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return { transferId, status: 'imported', application };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};
