import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateTotpSecret } from '../../utils/totp.js';
import { recordAuditLog } from '../audit/audit.repository.js';
import { createInviteInTx } from './platform.invitations.repository.js';

export const CANONICAL_CHECK_TYPES = [
  'udise',
  'board_affiliation',
  'phone_callback',
  'email_verification',
  'authorization_letter',
  'agreement',
];

export const insertPlatformAuditLogTx = async (
  db,
  {
    actorPlatformAdminId = null,
    schoolId = null,
    inquiryId = null,
    entityType,
    entityId,
    action,
    reason = null,
    beforeState = null,
    afterState = null,
    ipAddress = null,
  }
) => {
  await db.query(
    `INSERT INTO platform_audit_logs (
       actor_platform_admin_id, school_id, inquiry_id, entity_type, entity_id,
       action, reason, before_state, after_state, ip_address
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)`,
    [
      actorPlatformAdminId,
      schoolId,
      inquiryId,
      entityType,
      Number(entityId),
      action,
      reason,
      beforeState ? JSON.stringify(beforeState) : null,
      afterState ? JSON.stringify(afterState) : null,
      ipAddress,
    ]
  );
};

export const computeVerificationReadiness = ({
  inquiry = {},
  checks = [],
  documents = [],
} = {}) => {
  const checksByType = {};
  for (const row of checks) {
    checksByType[row.check_type] = row;
  }

  const latestDocByType = {};
  for (const doc of documents) {
    if (!latestDocByType[doc.document_type]) {
      latestDocByType[doc.document_type] = doc;
    }
  }

  const missingForVerified = [];

  const checkSatisfied = (type, allowNaWhenMissingField, fieldValue) => {
    const status = checksByType[type]?.status || 'pending';
    if (status === 'verified') return true;
    if (status === 'not_applicable' && allowNaWhenMissingField && !fieldValue) return true;
    return false;
  };

  if (!checkSatisfied('udise', true, inquiry.udise_code)) {
    missingForVerified.push('UDISE Verification check must be verified (or N/A when not applicable)');
  }
  if (!checkSatisfied('board_affiliation', true, inquiry.affiliation_number)) {
    missingForVerified.push(
      'Board Affiliation check must be verified (or N/A when affiliation number not applicable)'
    );
  }
  if (!checkSatisfied('phone_callback', false)) {
    missingForVerified.push('Official Phone Callback verification is required');
  }
  if (!checkSatisfied('email_verification', false)) {
    missingForVerified.push('Official Email verification is required');
  }
  if (!checkSatisfied('authorization_letter', false)) {
    missingForVerified.push('Authorization Letter review check must be verified');
  }

  if (latestDocByType.registration_cert?.review_status !== 'approved') {
    missingForVerified.push('Registration Certificate document must be uploaded and approved');
  }

  const affiliationNa =
    checksByType.board_affiliation?.status === 'not_applicable' && !inquiry.affiliation_number;
  if (!affiliationNa && latestDocByType.affiliation_cert?.review_status !== 'approved') {
    missingForVerified.push('Affiliation Certificate document must be uploaded and approved');
  }

  if (latestDocByType.authorization_letter?.review_status !== 'approved') {
    missingForVerified.push('Signed Authorization Letter document must be uploaded and approved');
  }

  const missingForAgreementSigned = [...missingForVerified];
  if (checksByType.agreement?.status !== 'verified') {
    missingForAgreementSigned.push('Agreement Status verification check must be marked verified');
  }
  if (latestDocByType.agreement?.review_status !== 'approved') {
    missingForAgreementSigned.push('Signed School Agreement document must be uploaded and approved');
  }

  return {
    canApproveVerified: missingForVerified.length === 0,
    canSignAgreement: missingForAgreementSigned.length === 0,
    missingForVerified,
    missingForAgreementSigned,
  };
};

export const seedVerificationChecksTx = async (client, { inquiryId = null, schoolId = null }) => {
  for (const checkType of CANONICAL_CHECK_TYPES) {
    if (inquiryId) {
      await client.query(
        `INSERT INTO school_verification_checks (inquiry_id, school_id, check_type, status)
         VALUES ($1, $2, $3, 'pending')
         ON CONFLICT (inquiry_id, check_type) WHERE inquiry_id IS NOT NULL DO NOTHING`,
        [inquiryId, schoolId, checkType]
      );
    } else if (schoolId) {
      await client.query(
        `INSERT INTO school_verification_checks (inquiry_id, school_id, check_type, status)
         VALUES (NULL, $1, $2, 'pending')
         ON CONFLICT (school_id, check_type) WHERE school_id IS NOT NULL DO NOTHING`,
        [schoolId, checkType]
      );
    }
  }
};

export const recomputeInquiryDocumentStatusTx = async (client, inquiryId) => {
  if (!inquiryId) return null;
  const { rows: docs } = await client.query(
    `SELECT document_type, review_status
     FROM school_documents
     WHERE inquiry_id = $1
     ORDER BY created_at DESC, id DESC`,
    [inquiryId]
  );

  let nextDocStatus = 'pending';
  if (docs.length > 0) {
    const latest = new Map();
    for (const d of docs) {
      if (!latest.has(d.document_type)) {
        latest.set(d.document_type, d.review_status);
      }
    }
    const statuses = [...latest.values()];
    if (statuses.some((s) => s === 'rejected')) {
      nextDocStatus = 'rejected';
    } else if (
      latest.get('registration_cert') === 'approved' &&
      latest.get('authorization_letter') === 'approved' &&
      latest.get('agreement') === 'approved'
    ) {
      nextDocStatus = 'approved';
    } else if (statuses.some((s) => s === 'pending')) {
      nextDocStatus = 'submitted';
    } else {
      nextDocStatus = 'incomplete';
    }
  }

  await client.query(
    `UPDATE school_inquiries
     SET document_status = $2, updated_at = NOW()
     WHERE id = $1`,
    [inquiryId, nextDocStatus]
  );
  return nextDocStatus;
};

export const findActivePlatformAdminsList = async () => {
  const { rows } = await pool.query(
    `SELECT id, name, email, is_active, last_login_at
     FROM platform_admins
     WHERE is_active = TRUE
     ORDER BY id ASC`
  );
  return rows;
};

export const createOnboardingApplicationTx = async ({
  referenceCode,
  schoolName,
  schoolCode,
  slug,
  udiseCode = null,
  board,
  affiliationNumber = null,
  addressLine,
  city,
  state,
  pinCode,
  contactPhone,
  contactEmail,
  contactName,
  contactDesignation,
  registrationType,
  registrationName,
  registrationNumber,
  panNumber = null,
  studentCountEstimate,
  estimatedTeachers,
  gstin = null,
  websiteUrl = null,
  preferredDomain = null,
  secondaryContactName = null,
  secondaryContactEmail = null,
  secondaryContactPhone = null,
  assignedReviewerId = null,
  message = null,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `INSERT INTO school_inquiries (
         reference_code, school_name, school_code, udise_code, board, affiliation_number,
         address_line, city, state, pin_code,
         student_count_estimate, estimated_teachers,
         contact_name, contact_designation, contact_email, contact_phone,
         registration_type, registration_name, registration_number, pan_number, gstin, website_url,
         preferred_slug, preferred_domain,
         secondary_contact_name, secondary_contact_email, secondary_contact_phone,
         assigned_reviewer_id, message,
         status, verification_status, document_status
       )
       VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10,
         $11, $12,
         $13, $14, $15, $16,
         $17, $18, $19, $20, $21, $22,
         $23, $24,
         $25, $26, $27,
         $28, $29,
         'contacted', 'verifying', 'pending'
       )
       RETURNING *`,
      [
        referenceCode,
        schoolName,
        schoolCode,
        udiseCode,
        board,
        affiliationNumber,
        addressLine,
        city,
        state,
        pinCode,
        studentCountEstimate,
        estimatedTeachers,
        contactName || schoolName,
        contactDesignation || 'Principal / Authorized Signatory',
        contactEmail,
        contactPhone,
        registrationType,
        registrationName,
        registrationNumber,
        panNumber,
        gstin,
        websiteUrl,
        slug,
        preferredDomain,
        secondaryContactName,
        secondaryContactEmail,
        secondaryContactPhone,
        assignedReviewerId || platformAdminId,
        message,
      ]
    );
    const inquiry = rows[0];

    await seedVerificationChecksTx(client, { inquiryId: inquiry.id });

    await client.query(
      `INSERT INTO school_application_history (
         inquiry_id, from_status, to_status, changed_by_admin_id, notes
       )
       VALUES ($1, NULL, 'verifying', $2, 'Application initiated via 3-step Create School Wizard')`,
      [inquiry.id, platformAdminId]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      inquiryId: inquiry.id,
      entityType: 'school_application',
      entityId: inquiry.id,
      action: 'platform.application_created',
      reason: 'Wizard Step 1 created school application',
      afterState: {
        referenceCode,
        schoolName,
        schoolCode,
        verificationStatus: 'verifying',
      },
      ipAddress,
    });

    await client.query('COMMIT');
    return findOnboardingApplicationDetails(inquiry.id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findOnboardingApplicationDetails = async (inquiryId) => {
  const inqRes = await pool.query(
    `SELECT si.*,
            pa.name AS assigned_reviewer_name,
            pa.email AS assigned_reviewer_email,
            vpa.name AS verified_by_name,
            s.code AS provisioned_school_code,
            ss.slug AS provisioned_slug
     FROM school_inquiries si
     LEFT JOIN platform_admins pa ON pa.id = si.assigned_reviewer_id
     LEFT JOIN platform_admins vpa ON vpa.id = si.verified_by
     LEFT JOIN schools s ON s.id = si.provisioned_school_id
     LEFT JOIN school_sites ss ON ss.school_id = si.provisioned_school_id
     WHERE si.id = $1
     LIMIT 1`,
    [inquiryId]
  );
  const inquiry = inqRes.rows[0];
  if (!inquiry) {
    throw new ApiError(404, 'School application not found');
  }

  // Ensure checks exist if this lead originally came from the landing page before Step 2 review
  const existingChecks = await pool.query(
    `SELECT id FROM school_verification_checks WHERE inquiry_id = $1 LIMIT 1`,
    [inquiryId]
  );
  if (existingChecks.rows.length === 0) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await seedVerificationChecksTx(client, {
        inquiryId,
        schoolId: inquiry.provisioned_school_id || null,
      });
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const [checksRes, docsRes, historyRes, auditRes] = await Promise.all([
    pool.query(
      `SELECT svc.*, pa.name AS reviewer_name
       FROM school_verification_checks svc
       LEFT JOIN platform_admins pa ON pa.id = svc.reviewer_id
       WHERE svc.inquiry_id = $1
       ORDER BY svc.id ASC`,
      [inquiryId]
    ),
    pool.query(
      `SELECT sd.id, sd.inquiry_id, sd.school_id, sd.document_type, sd.storage_provider,
              sd.resource_type, sd.original_filename, sd.mime_type, sd.file_size_bytes,
              sd.review_status, sd.review_notes, sd.reviewed_at, sd.created_at,
              upa.name AS uploaded_by_name, rpa.name AS reviewed_by_name
       FROM school_documents sd
       LEFT JOIN platform_admins upa ON upa.id = sd.uploaded_by_admin_id
       LEFT JOIN platform_admins rpa ON rpa.id = sd.reviewed_by_admin_id
       WHERE sd.inquiry_id = $1
       ORDER BY sd.created_at DESC, sd.id DESC`,
      [inquiryId]
    ),
    pool.query(
      `SELECT sah.*, pa.name AS changed_by_name
       FROM school_application_history sah
       LEFT JOIN platform_admins pa ON pa.id = sah.changed_by_admin_id
       WHERE sah.inquiry_id = $1
       ORDER BY sah.created_at DESC, sah.id DESC`,
      [inquiryId]
    ),
    pool.query(
      `SELECT pal.*, pa.name AS actor_name
       FROM platform_audit_logs pal
       LEFT JOIN platform_admins pa ON pa.id = pal.actor_platform_admin_id
       WHERE pal.inquiry_id = $1
       ORDER BY pal.created_at DESC, pal.id DESC
       LIMIT 50`,
      [inquiryId]
    ),
  ]);

  const readiness = computeVerificationReadiness({
    inquiry,
    checks: checksRes.rows,
    documents: docsRes.rows,
  });

  return {
    application: inquiry,
    verificationChecks: checksRes.rows,
    documents: docsRes.rows,
    applicationHistory: historyRes.rows,
    auditLogs: auditRes.rows,
    readiness,
  };
};

export const updateOnboardingApplicationTx = async ({
  inquiryId,
  updates = {},
  platformAdminId,
  ipAddress = null,
}) => {
  const fieldColumnMap = {
    schoolName: 'school_name',
    schoolCode: 'school_code',
    preferredSlug: 'preferred_slug',
    udiseCode: 'udise_code',
    board: 'board',
    affiliationNumber: 'affiliation_number',
    addressLine: 'address_line',
    city: 'city',
    state: 'state',
    pinCode: 'pin_code',
    contactPhone: 'contact_phone',
    contactEmail: 'contact_email',
    contactName: 'contact_name',
    contactDesignation: 'contact_designation',
    registrationType: 'registration_type',
    registrationName: 'registration_name',
    registrationNumber: 'registration_number',
    panNumber: 'pan_number',
    studentCountEstimate: 'student_count_estimate',
    estimatedTeachers: 'estimated_teachers',
    gstin: 'gstin',
    websiteUrl: 'website_url',
    preferredDomain: 'preferred_domain',
    secondaryContactName: 'secondary_contact_name',
    secondaryContactEmail: 'secondary_contact_email',
    secondaryContactPhone: 'secondary_contact_phone',
    authorizedPersonName: 'authorized_person_name',
    authorizedPersonDesignation: 'authorized_person_designation',
    authorizedPersonPhone: 'authorized_person_phone',
    authorizedPersonEmail: 'authorized_person_email',
    billingContactName: 'billing_contact_name',
    billingContactEmail: 'billing_contact_email',
    billingContactPhone: 'billing_contact_phone',
    assignedReviewerId: 'assigned_reviewer_id',
  };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevRes = await client.query(
      `SELECT * FROM school_inquiries WHERE id = $1 FOR UPDATE`,
      [inquiryId]
    );
    const beforeState = prevRes.rows[0];
    if (!beforeState) {
      throw new ApiError(404, 'School application not found');
    }

    const setClauses = ['updated_at = NOW()'];
    const params = [inquiryId];
    const changedKeys = {};

    for (const [key, col] of Object.entries(fieldColumnMap)) {
      if (updates[key] !== undefined) {
        params.push(updates[key]);
        setClauses.push(`${col} = $${params.length}`);
        changedKeys[key] = { before: beforeState[col], after: updates[key] };
      }
    }

    if (params.length > 1) {
      await client.query(
        `UPDATE school_inquiries SET ${setClauses.join(', ')} WHERE id = $1`,
        params
      );
      await insertPlatformAuditLogTx(client, {
        actorPlatformAdminId: platformAdminId,
        inquiryId,
        schoolId: beforeState.provisioned_school_id || null,
        entityType: 'school_application',
        entityId: inquiryId,
        action: 'platform.application_updated',
        reason: updates.reason || 'Updated school application details',
        beforeState: changedKeys,
        ipAddress,
      });
    }

    await client.query('COMMIT');
    return findOnboardingApplicationDetails(inquiryId);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const updateVerificationCheckTx = async ({
  inquiryId = null,
  schoolId = null,
  checkType,
  status,
  notes = null,
  reviewerId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (inquiryId) {
      const inq = await client.query(`SELECT id, verification_status, provisioned_school_id FROM school_inquiries WHERE id = $1 FOR UPDATE`, [inquiryId]);
      if (!inq.rows[0]) throw new ApiError(404, 'School application not found');
      await seedVerificationChecksTx(client, {
        inquiryId,
        schoolId: inq.rows[0].provisioned_school_id || null,
      });
    } else if (schoolId) {
      const sch = await client.query(`SELECT id FROM schools WHERE id = $1 FOR UPDATE`, [schoolId]);
      if (!sch.rows[0]) throw new ApiError(404, 'School not found');
      await seedVerificationChecksTx(client, { schoolId });
    }

    const whereClause = inquiryId
      ? `inquiry_id = $1 AND check_type = $2`
      : `school_id = $1 AND check_type = $2`;
    const targetId = inquiryId || schoolId;

    const prevRes = await client.query(
      `SELECT * FROM school_verification_checks WHERE ${whereClause} LIMIT 1`,
      [targetId, checkType]
    );
    const beforeState = prevRes.rows[0] || null;

    const { rows } = await client.query(
      `UPDATE school_verification_checks
       SET status = $3,
           notes = CASE WHEN $4 THEN $5 ELSE notes END,
           reviewer_id = $6,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE ${whereClause}
       RETURNING *`,
      [targetId, checkType, status, notes !== undefined, notes ?? null, reviewerId]
    );

    if (inquiryId) {
      const appRes = await client.query(
        `SELECT verification_status FROM school_inquiries WHERE id = $1`,
        [inquiryId]
      );
      if (appRes.rows[0]?.verification_status === 'lead') {
        await client.query(
          `UPDATE school_inquiries
           SET verification_status = 'verifying', status = CASE WHEN status = 'pending' THEN 'contacted' ELSE status END, updated_at = NOW()
           WHERE id = $1`,
          [inquiryId]
        );
        await client.query(
          `INSERT INTO school_application_history (inquiry_id, from_status, to_status, changed_by_admin_id, notes)
           VALUES ($1, 'lead', 'verifying', $2, 'Verification checks started')`,
          [inquiryId, reviewerId]
        );
      }
    }

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: reviewerId,
      inquiryId: inquiryId || rows[0].inquiry_id || null,
      schoolId: schoolId || rows[0].school_id || null,
      entityType: 'verification_check',
      entityId: rows[0].id,
      action: 'platform.verification_check_updated',
      reason: notes || `Marked ${checkType} check as ${status}`,
      beforeState: beforeState ? { status: beforeState.status, notes: beforeState.notes } : null,
      afterState: { checkType, status, notes: rows[0].notes },
      ipAddress,
    });

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const transitionApplicationVerificationStatusTx = async ({
  inquiryId,
  verificationStatus,
  reason = null,
  notes = null,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inqRes = await client.query(
      `SELECT * FROM school_inquiries WHERE id = $1 FOR UPDATE`,
      [inquiryId]
    );
    const inquiry = inqRes.rows[0];
    if (!inquiry) {
      throw new ApiError(404, 'School application not found');
    }

    const fromStatus = inquiry.verification_status;
    if (inquiry.status === 'provisioned' && verificationStatus !== 'suspended') {
      throw new ApiError(409, 'Provisioned school applications must be managed on the School Profile');
    }

    if ((verificationStatus === 'rejected' || verificationStatus === 'suspended') && (!reason || reason.trim().length < 5)) {
      throw new ApiError(400, 'A reason of at least 5 characters is required for rejection or suspension');
    }

    if (verificationStatus === 'verified' || verificationStatus === 'agreement_signed') {
      await seedVerificationChecksTx(client, { inquiryId });
      const [checksRes, docsRes] = await Promise.all([
        client.query(`SELECT * FROM school_verification_checks WHERE inquiry_id = $1`, [inquiryId]),
        client.query(
          `SELECT document_type, review_status
           FROM school_documents
           WHERE inquiry_id = $1
           ORDER BY created_at DESC, id DESC`,
          [inquiryId]
        ),
      ]);
      const readiness = computeVerificationReadiness({
        inquiry,
        checks: checksRes.rows,
        documents: docsRes.rows,
      });

      if (verificationStatus === 'verified' && !readiness.canApproveVerified) {
        throw new ApiError(
          400,
          `Cannot approve verification yet: ${readiness.missingForVerified[0]}`
        );
      }
      if (verificationStatus === 'agreement_signed' && !readiness.canSignAgreement) {
        throw new ApiError(
          400,
          `Cannot complete agreement sign-off yet: ${readiness.missingForAgreementSigned[0]}`
        );
      }
    }

    const legacyStatus =
      verificationStatus === 'rejected'
        ? 'rejected'
        : verificationStatus === 'lead'
          ? 'pending'
          : inquiry.status === 'provisioned'
            ? 'provisioned'
            : 'contacted';

    const { rows } = await client.query(
      `UPDATE school_inquiries
       SET verification_status = $2,
           status = $3,
           rejection_reason = CASE WHEN $2 IN ('rejected', 'suspended') THEN $4 ELSE NULL END,
           verified_by = CASE WHEN $2 IN ('verified', 'agreement_signed') THEN $5 ELSE verified_by END,
           verified_at = CASE WHEN $2 = 'verified' THEN COALESCE(verified_at, NOW()) ELSE verified_at END,
           agreement_signed_at = CASE WHEN $2 = 'agreement_signed' THEN NOW() ELSE agreement_signed_at END,
           review_notes = COALESCE($6, review_notes),
           reviewed_by_platform_admin_id = $5,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [inquiryId, verificationStatus, legacyStatus, reason, platformAdminId, notes || reason]
    );

    await client.query(
      `INSERT INTO school_application_history (
         inquiry_id, from_status, to_status, changed_by_admin_id, reason, notes
       )
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [inquiryId, fromStatus, verificationStatus, platformAdminId, reason, notes]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      inquiryId,
      schoolId: inquiry.provisioned_school_id || null,
      entityType: 'school_application',
      entityId: inquiryId,
      action: `platform.application_${verificationStatus}`,
      reason: reason || notes || `Transitioned application from ${fromStatus} to ${verificationStatus}`,
      beforeState: { verificationStatus: fromStatus },
      afterState: { verificationStatus, rejectionReason: rows[0].rejection_reason },
      ipAddress,
    });

    await client.query('COMMIT');
    return findOnboardingApplicationDetails(inquiryId);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const createPrivateDocumentRecordTx = async ({
  inquiryId = null,
  schoolId = null,
  documentType,
  storageProvider,
  storageKey,
  resourceType,
  originalFilename,
  mimeType,
  fileSizeBytes,
  uploadedByAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let resolvedInquiryId = inquiryId;
    let resolvedSchoolId = schoolId;

    if (inquiryId) {
      const inq = await client.query(
        `SELECT id, provisioned_school_id FROM school_inquiries WHERE id = $1 FOR UPDATE`,
        [inquiryId]
      );
      if (!inq.rows[0]) throw new ApiError(404, 'School application not found');
      resolvedSchoolId = resolvedSchoolId || inq.rows[0].provisioned_school_id || null;
    } else if (schoolId) {
      const sch = await client.query(`SELECT id FROM schools WHERE id = $1 FOR UPDATE`, [schoolId]);
      if (!sch.rows[0]) throw new ApiError(404, 'School not found');
      const linked = await client.query(
        `SELECT id FROM school_inquiries WHERE provisioned_school_id = $1 LIMIT 1`,
        [schoolId]
      );
      if (linked.rows[0]) resolvedInquiryId = linked.rows[0].id;
    }

    const { rows } = await client.query(
      `INSERT INTO school_documents (
         inquiry_id, school_id, document_type, storage_provider, storage_key,
         resource_type, original_filename, mime_type, file_size_bytes,
         review_status, uploaded_by_admin_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', $10)
       RETURNING id, inquiry_id, school_id, document_type, storage_provider,
                 resource_type, original_filename, mime_type, file_size_bytes,
                 review_status, review_notes, created_at`,
      [
        resolvedInquiryId,
        resolvedSchoolId,
        documentType,
        storageProvider,
        storageKey,
        resourceType,
        originalFilename,
        mimeType,
        fileSizeBytes,
        uploadedByAdminId,
      ]
    );
    const doc = rows[0];

    if (resolvedInquiryId) {
      await recomputeInquiryDocumentStatusTx(client, resolvedInquiryId);
    }

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: uploadedByAdminId,
      inquiryId: resolvedInquiryId,
      schoolId: resolvedSchoolId,
      entityType: 'school_document',
      entityId: doc.id,
      action: 'platform.private_document_uploaded',
      reason: `Uploaded private ${documentType}: ${originalFilename}`,
      afterState: {
        documentType,
        storageProvider,
        originalFilename,
        fileSizeBytes,
      },
      ipAddress,
    });

    await client.query('COMMIT');
    return doc;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findPrivateDocumentWithKeyById = async (documentId) => {
  const { rows } = await pool.query(
    `SELECT * FROM school_documents WHERE id = $1 LIMIT 1`,
    [documentId]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Document not found');
  }
  return rows[0];
};

export const reviewPrivateDocumentTx = async ({
  documentId,
  reviewStatus,
  reviewNotes = null,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevRes = await client.query(
      `SELECT * FROM school_documents WHERE id = $1 FOR UPDATE`,
      [documentId]
    );
    const prev = prevRes.rows[0];
    if (!prev) {
      throw new ApiError(404, 'Document not found');
    }

    const { rows } = await client.query(
      `UPDATE school_documents
       SET review_status = $2,
           review_notes = CASE WHEN $3 THEN $4 ELSE review_notes END,
           reviewed_by_admin_id = $5,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, inquiry_id, school_id, document_type, storage_provider,
                 resource_type, original_filename, mime_type, file_size_bytes,
                 review_status, review_notes, reviewed_at, created_at`,
      [documentId, reviewStatus, reviewNotes !== undefined, reviewNotes ?? null, platformAdminId]
    );

    if (prev.inquiry_id) {
      await recomputeInquiryDocumentStatusTx(client, prev.inquiry_id);
    }

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      inquiryId: prev.inquiry_id,
      schoolId: prev.school_id,
      entityType: 'school_document',
      entityId: documentId,
      action: 'platform.private_document_reviewed',
      reason: reviewNotes || `Document marked ${reviewStatus}`,
      beforeState: { reviewStatus: prev.review_status },
      afterState: { reviewStatus, reviewNotes: rows[0].review_notes },
      ipAddress,
    });

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const completeVerifiedApplicationStep3Tx = async ({
  inquiryId,
  schoolCode,
  slug,
  customDomain = null,
  planCode = 'starter',
  startsAt = null,
  endsAt = null,
  maxStudents = null,
  maxTeachers = null,
  maxAdmins = null,
  maxStorageMb = null,
  featureFlags = null,
  billingCycle = 'annual',
  pricePaise = null,
  customPricePaise = null,
  paymentStatus = 'pending',
  adminName,
  adminEmail,
  adminPhone = null,
  adminDesignation = 'Principal / School Admin',
  primaryColor = '#0071e3',
  reason = 'Verified onboarding completion',
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const inqRes = await client.query(
      `SELECT * FROM school_inquiries WHERE id = $1 FOR UPDATE`,
      [inquiryId]
    );
    const inq = inqRes.rows[0];
    if (!inq) {
      throw new ApiError(404, 'School application not found');
    }
    if (inq.status === 'provisioned' && inq.provisioned_school_id) {
      throw new ApiError(409, 'This application has already been provisioned');
    }
    if (inq.verification_status !== 'agreement_signed') {
      throw new ApiError(
        400,
        'Step 3 is locked until verification checks pass and agreement sign-off is completed'
      );
    }

    const planRes = await client.query(
      `SELECT id, code, name, default_max_students, default_max_storage_mb, features
       FROM plans
       WHERE LOWER(code) = $1 AND is_active = TRUE
       LIMIT 1`,
      [String(planCode || 'starter').toLowerCase()]
    );
    const plan = planRes.rows[0];
    if (!plan) {
      throw new ApiError(400, `Unknown plan code: ${planCode}`);
    }

    const finalCode = (schoolCode || inq.school_code || '').trim().toUpperCase();
    if (!finalCode) {
      throw new ApiError(400, 'Unique schoolCode is required');
    }
    const finalSlug = (slug || inq.preferred_slug || finalCode.toLowerCase()).trim().toLowerCase();

    const schoolRes = await client.query(
      `INSERT INTO schools (
         name, code, email, phone,
         udise_code, affiliation_number, address_line, city, state, pin_code,
         registration_type, registration_name, registration_number, pan_number, gstin, website_url,
         estimated_students, estimated_teachers,
         secondary_contact_name, secondary_contact_email, secondary_contact_phone,
         authorized_person_name, authorized_person_designation, authorized_person_phone, authorized_person_email,
         billing_contact_name, billing_contact_email, billing_contact_phone,
         verification_status, verified_by, verified_at,
         account_manager_admin_id
       )
       VALUES (
         $1, $2, $3, $4,
         $5, $6, $7, $8, $9, $10,
         $11, $12, $13, $14, $15, $16,
         $17, $18,
         $19, $20, $21,
         $22, $23, $24, $25,
         $26, $27, $28,
         'active', $29, COALESCE($30::timestamptz, NOW()),
         $31
       )
       RETURNING *`,
      [
        inq.school_name,
        finalCode,
        inq.contact_email,
        inq.contact_phone,
        inq.udise_code,
        inq.affiliation_number,
        inq.address_line,
        inq.city,
        inq.state,
        inq.pin_code,
        inq.registration_type,
        inq.registration_name,
        inq.registration_number,
        inq.pan_number,
        inq.gstin,
        inq.website_url,
        inq.student_count_estimate,
        inq.estimated_teachers,
        inq.secondary_contact_name,
        inq.secondary_contact_email,
        inq.secondary_contact_phone,
        inq.authorized_person_name,
        inq.authorized_person_designation,
        inq.authorized_person_phone,
        inq.authorized_person_email,
        inq.billing_contact_name,
        inq.billing_contact_email,
        inq.billing_contact_phone,
        inq.verified_by || platformAdminId,
        inq.verified_at,
        inq.assigned_reviewer_id || platformAdminId,
      ]
    );
    const school = schoolRes.rows[0];

    const siteRes = await client.query(
      `INSERT INTO school_sites (
         school_id, slug, custom_domain, tagline, board, city, state,
         primary_color, accent_color, hero_heading, hero_subheading,
         about_heading, about_text
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '#0f172a', $9, $10, $11, $12)
       RETURNING *`,
      [
        school.id,
        finalSlug,
        customDomain ?? inq.preferred_domain ?? null,
        `${inq.school_name} • ${inq.city}, ${inq.state}`,
        inq.board,
        inq.city,
        inq.state,
        primaryColor,
        `Welcome to ${inq.school_name}`,
        `Independent ${inq.board} portal serving ${inq.city}, ${inq.state}.`,
        `About ${inq.school_name}`,
        `${inq.school_name} (${inq.city}, ${inq.state}) operates an isolated digital campus.`,
      ]
    );

    await client.query(
      `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
       VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE)
       ON CONFLICT (school_id, name) DO NOTHING`,
      [school.id]
    );

    // Passwordless verified School Admin registration + 48h single-use SHA-256 invitation
    const normalizedAdminEmail = adminEmail.toLowerCase();
    let adminUserId;
    const existingUser = await client.query(
      `SELECT id, totp_secret FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [normalizedAdminEmail]
    );
    if (existingUser.rows[0]) {
      adminUserId = existingUser.rows[0].id;
      if (!existingUser.rows[0].totp_secret) {
        await client.query(
          `UPDATE users SET totp_secret = $2, must_setup_2fa = TRUE WHERE id = $1`,
          [adminUserId, generateTotpSecret()]
        );
      }
    } else {
      const insertedUser = await client.query(
        `INSERT INTO users (
           name, email, phone, password_hash, totp_secret, totp_enabled,
           must_setup_2fa, onboarding_status, is_active
         )
         VALUES ($1, $2, $3, NULL, $4, FALSE, TRUE, 'invited', TRUE)
         RETURNING id`,
        [
          adminName,
          normalizedAdminEmail,
          adminPhone || inq.contact_phone || null,
          generateTotpSecret(),
        ]
      );
      adminUserId = insertedUser.rows[0].id;
    }

    await client.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
       VALUES ($1, $2, 'admin', TRUE)
       ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
      [adminUserId, school.id]
    );

    await client.query(
      `UPDATE schools SET primary_admin_user_id = $2 WHERE id = $1`,
      [school.id, adminUserId]
    );

    const { invitation, rawToken } = await createInviteInTx(client, {
      schoolId: school.id,
      invitedUserId: adminUserId,
      name: adminName,
      email: normalizedAdminEmail,
      phone: adminPhone || inq.contact_phone || null,
      designation: adminDesignation,
      isPrimaryAdmin: true,
      invitedByAdminId: platformAdminId,
      ipAddress,
    });

    const startExpr = startsAt ? '$3::timestamptz' : 'NOW()';
    const endExpr = endsAt ? '$4::timestamptz' : `NOW() + INTERVAL '365 days'`;
    const licParams = [
      school.id,
      plan.id,
      ...(startsAt ? [startsAt] : []),
      ...(endsAt ? [endsAt] : []),
    ];
    const idx = licParams.length + 1;
    const mergedFlags = {
      ...(plan.features || {}),
      ...(featureFlags || {}),
    };
    const finalStudents = maxStudents || plan.default_max_students;
    const finalStorage = maxStorageMb || plan.default_max_storage_mb;

    const licRes = await client.query(
      `INSERT INTO school_licenses (
         school_id, plan_id, starts_at, ends_at, grace_ends_at, status,
         max_students, max_storage_mb, feature_flags, status_reason, updated_by
       )
       VALUES (
         $1, $2, ${startExpr}, ${endExpr}, (${endExpr}) + INTERVAL '7 days',
         'active', $${idx}, $${idx + 1}, $${idx + 2}::jsonb, $${idx + 3}, $${idx + 4}
       )
       RETURNING *`,
      [
        ...licParams,
        finalStudents,
        finalStorage,
        JSON.stringify(mergedFlags),
        reason,
        platformAdminId,
      ]
    );

    // Link verification checks & private documents permanently to provisioned school_id
    await client.query(
      `UPDATE school_verification_checks SET school_id = $2, updated_at = NOW() WHERE inquiry_id = $1`,
      [inquiryId, school.id]
    );
    await client.query(
      `UPDATE school_documents SET school_id = $2, updated_at = NOW() WHERE inquiry_id = $1`,
      [inquiryId, school.id]
    );

    await client.query(
      `UPDATE school_inquiries
       SET status = 'provisioned',
           verification_status = 'active',
           provisioned_school_id = $2,
           reviewed_by_platform_admin_id = $3,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [inquiryId, school.id, platformAdminId]
    );

    await client.query(
      `INSERT INTO school_application_history (
         inquiry_id, from_status, to_status, changed_by_admin_id, reason, notes
       )
       VALUES ($1, 'agreement_signed', 'active', $2, $3, $4)`,
      [
        inquiryId,
        platformAdminId,
        reason,
        `Provisioned school ${finalCode} (${finalSlug}); verified admin ${normalizedAdminEmail} (${adminDesignation}); billing cycle: ${billingCycle}; maxTeachers=${maxTeachers ?? 'plan default'}, maxAdmins=${maxAdmins ?? 'plan default'}, paymentStatus=${paymentStatus}`,
      ]
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      schoolId: school.id,
      inquiryId,
      entityType: 'school',
      entityId: school.id,
      action: 'platform.school_provisioned_verified',
      reason,
      afterState: {
        schoolCode: finalCode,
        slug: finalSlug,
        planCode: plan.code,
        billingCycle,
        pricePaise: customPricePaise ?? pricePaise ?? null,
        paymentStatus,
        adminEmail: normalizedAdminEmail,
        adminDesignation,
      },
      ipAddress,
    });

    await recordAuditLog(
      {
        schoolId: school.id,
        actorUserId: null,
        entityType: 'school',
        entityId: school.id,
        action: 'platform.school_provisioned_verified',
        metadata: {
          platformAdminId,
          inquiryId,
          schoolCode: finalCode,
          slug: finalSlug,
          adminDesignation,
          maxTeachers: maxTeachers ?? null,
          maxAdmins: maxAdmins ?? null,
          reason,
        },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      school,
      site: siteRes.rows[0],
      license: licRes.rows[0],
      invitation,
      inviteToken: rawToken,
      admin: {
        userId: adminUserId,
        name: adminName,
        email: normalizedAdminEmail,
        designation: adminDesignation,
        pendingOnboardingSetup: true,
      },
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};
