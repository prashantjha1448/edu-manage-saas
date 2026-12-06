import { pool } from '../../config/db.js';
import { assertSchoolSeatLimitTx } from '../../middlewares/license.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { generateTotpSecret } from '../../utils/totp.js';
import { recordAuditLog } from '../audit/audit.repository.js';
import { createInviteInTx } from './platform.invitations.repository.js';
import { insertPlatformAuditLogTx, seedVerificationChecksTx } from './platform.onboarding.repository.js';
import { computeGstBreakdown } from './platform.system.repository.js';

export const findPlatformAdminByEmail = async (email, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, name, email, role, password_hash, totp_secret, totp_enabled, is_active, last_login_at
     FROM platform_admins
     WHERE LOWER(email) = $1
     LIMIT 1`,
    [email.toLowerCase()]
  );
  return rows[0] || null;
};

export const findPlatformAdminById = async (id, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, name, email, role, totp_secret, totp_enabled, is_active, last_login_at, created_at
     FROM platform_admins
     WHERE id = $1
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
};

export const setPlatformAdminTotpSecret = async ({ id, totpSecret }, db = pool) => {
  await db.query(
    `UPDATE platform_admins
     SET totp_secret = $2, totp_enabled = TRUE, updated_at = NOW()
     WHERE id = $1`,
    [id, totpSecret]
  );
};

export const updatePlatformAdminLastLogin = async (id, db = pool) => {
  await db.query(
    `UPDATE platform_admins SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [id]
  );
};

export const savePlatformRefreshToken = async (
  { platformAdminId, tokenHash, expiresAt, userAgent, ipAddress },
  db = pool
) => {
  await db.query(
    `INSERT INTO platform_refresh_tokens (
       platform_admin_id, token_hash, expires_at, user_agent, ip_address
     )
     VALUES ($1, $2, $3, $4, $5)`,
    [platformAdminId, tokenHash, expiresAt, userAgent || null, ipAddress || null]
  );
};

export const findPlatformRefreshTokenByHash = async (tokenHash, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, platform_admin_id, token_hash, expires_at, revoked_at, replaced_by_hash
     FROM platform_refresh_tokens
     WHERE token_hash = $1`,
    [tokenHash]
  );
  return rows[0] || null;
};

export const revokePlatformRefreshToken = async (
  tokenHash,
  replacedByHash = null,
  db = pool
) => {
  await db.query(
    `UPDATE platform_refresh_tokens
     SET revoked_at = NOW(), replaced_by_hash = $2
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash, replacedByHash]
  );
};

export const revokeAllPlatformRefreshTokens = async (platformAdminId, db = pool) => {
  await db.query(
    `UPDATE platform_refresh_tokens
     SET revoked_at = NOW()
     WHERE platform_admin_id = $1 AND revoked_at IS NULL`,
    [platformAdminId]
  );
};

export const findActivePlans = async (db = pool) => {
  const { rows } = await db.query(
    `SELECT id, code, name, description, price_paise, billing_cycle,
            default_max_students, max_teachers, max_admins,
            default_max_storage_mb, features, extra_limits, is_active
     FROM plans
     WHERE is_active = TRUE
     ORDER BY price_paise ASC, id ASC`
  );
  return rows;
};

export const findPlanByCode = async (code, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, code, name, price_paise, billing_cycle,
            default_max_students, max_teachers, max_admins,
            default_max_storage_mb, features, extra_limits
     FROM plans
     WHERE LOWER(code) = $1 AND is_active = TRUE
     LIMIT 1`,
    [code.toLowerCase()]
  );
  return rows[0] || null;
};

export const createSchoolInquiry = async ({
  referenceCode,
  schoolName,
  board,
  city,
  state,
  studentCountEstimate = null,
  contactName,
  contactDesignation,
  contactEmail,
  contactPhone,
  preferredSlug = null,
  preferredDomain = null,
  message = null,
}) => {
  const { rows } = await pool.query(
    `INSERT INTO school_inquiries (
       reference_code, school_name, board, city, state, student_count_estimate,
       contact_name, contact_designation, contact_email, contact_phone,
       preferred_slug, preferred_domain, message, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'pending')
     RETURNING *`,
    [
      referenceCode,
      schoolName,
      board,
      city,
      state,
      studentCountEstimate,
      contactName,
      contactDesignation,
      contactEmail,
      contactPhone,
      preferredSlug,
      preferredDomain,
      message,
    ]
  );
  return rows[0];
};

export const findSchoolInquiries = async ({
  status = null,
  verificationStatus = null,
  search = null,
} = {}) => {
  const clauses = [];
  const params = [];
  if (status) {
    params.push(status);
    clauses.push(`si.status = $${params.length}`);
  }
  if (verificationStatus) {
    params.push(verificationStatus);
    clauses.push(`si.verification_status = $${params.length}`);
  }
  if (search && String(search).trim()) {
    const pattern = `%${escapeLikePattern(String(search).trim())}%`;
    params.push(pattern);
    clauses.push(
      `(si.school_name ILIKE $${params.length} ESCAPE '\\' OR si.reference_code ILIKE $${params.length} ESCAPE '\\' OR COALESCE(si.udise_code, '') ILIKE $${params.length} ESCAPE '\\' OR COALESCE(si.school_code, '') ILIKE $${params.length} ESCAPE '\\')`
    );
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT si.*, s.code AS provisioned_school_code, ss.slug AS provisioned_slug,
            rpa.name AS assigned_reviewer_name,
            (SELECT COUNT(*)::int FROM school_verification_checks svc WHERE svc.inquiry_id = si.id AND svc.status IN ('verified', 'not_applicable')) AS checks_passed_count,
            (SELECT COUNT(*)::int FROM school_verification_checks svc WHERE svc.inquiry_id = si.id) AS checks_total_count,
            (SELECT COUNT(*)::int FROM school_documents sd WHERE sd.inquiry_id = si.id AND sd.review_status = 'approved') AS docs_approved_count,
            (SELECT COUNT(*)::int FROM school_documents sd WHERE sd.inquiry_id = si.id) AS docs_total_count
     FROM school_inquiries si
     LEFT JOIN schools s ON s.id = si.provisioned_school_id
     LEFT JOIN school_sites ss ON ss.school_id = si.provisioned_school_id
     LEFT JOIN platform_admins rpa ON rpa.id = si.assigned_reviewer_id
     ${where}
     ORDER BY si.updated_at DESC, si.created_at DESC
     LIMIT 150`,
    params
  );
  return rows;
};

export const updateSchoolInquiryStatus = async ({
  inquiryId,
  status,
  reviewNotes = null,
  reviewerPlatformAdminId,
}) => {
  const { rows } = await pool.query(
    `UPDATE school_inquiries
     SET status = $2,
         review_notes = COALESCE($3, review_notes),
         reviewed_by_platform_admin_id = $4,
         reviewed_at = NOW(),
         updated_at = NOW()
     WHERE id = $1 AND status <> 'provisioned'
     RETURNING *`,
    [inquiryId, status, reviewNotes, reviewerPlatformAdminId]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Inquiry not found or already provisioned');
  }
  return rows[0];
};

const insertInitialLicenseForSchoolTx = async (client, { schoolId, planCode, updatedBy }) => {
  const plan = await findPlanByCode(planCode || 'starter', client);
  if (!plan) {
    throw new ApiError(400, `Unknown plan code: ${planCode}`);
  }
  const { rows } = await client.query(
    `INSERT INTO school_licenses (
       school_id, plan_id, starts_at, ends_at, grace_ends_at, status,
       max_students, max_storage_mb, feature_flags, status_reason, updated_by
     )
     VALUES (
       $1, $2, NOW(), NOW() + INTERVAL '365 days', NOW() + INTERVAL '372 days',
       'active', $3, $4, $5::jsonb, 'Initial license issued on provisioning', $6
     )
     ON CONFLICT (school_id) DO NOTHING
     RETURNING *`,
    [
      schoolId,
      plan.id,
      plan.default_max_students,
      plan.default_max_storage_mb,
      JSON.stringify(plan.features || {}),
      updatedBy,
    ]
  );
  return rows[0] || null;
};

const upsertSchoolAdminUserTx = async (client, { schoolId, name, email, phone }) => {
  let userId;
  let hasSecret = false;
  if (email) {
    const byEmail = await client.query(
      `SELECT id, totp_secret FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [email.toLowerCase()]
    );
    if (byEmail.rows[0]) {
      userId = byEmail.rows[0].id;
      hasSecret = Boolean(byEmail.rows[0].totp_secret);
    }
  }
  if (!userId && phone) {
    const byPhone = await client.query(`SELECT id, totp_secret FROM users WHERE phone = $1 LIMIT 1`, [phone]);
    if (byPhone.rows[0]) {
      userId = byPhone.rows[0].id;
      hasSecret = Boolean(byPhone.rows[0].totp_secret);
    }
  }
  if (!userId) {
    const inserted = await client.query(
      `INSERT INTO users (
         name, email, phone, password_hash, totp_secret, totp_enabled,
         must_setup_2fa, onboarding_status, is_active
       )
       VALUES ($1, $2, $3, NULL, $4, FALSE, TRUE, 'invited', TRUE)
       RETURNING id`,
      [name, email ? email.toLowerCase() : null, phone || null, generateTotpSecret()]
    );
    userId = inserted.rows[0].id;
  } else if (!hasSecret) {
    await client.query(
      `UPDATE users SET totp_secret = $2, must_setup_2fa = TRUE WHERE id = $1`,
      [userId, generateTotpSecret()]
    );
  }

  await client.query(
    `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
     VALUES ($1, $2, 'admin', TRUE)
     ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
    [userId, schoolId]
  );

  return { userId, name, email: email ? email.toLowerCase() : null, phone: phone || null };
};

export const provisionSchoolFromInquiryTx = async ({
  inquiryId,
  schoolCode,
  slug,
  customDomain = null,
  adminNameOverride = null,
  adminEmailOverride = null,
  adminPhoneOverride = null,
  adminDesignation = 'Principal / School Admin',
  primaryColor = '#1d4ed8',
  planCode = 'starter',
  reviewNotes = null,
  reviewerPlatformAdminId,
  ipAddress,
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
      throw new ApiError(404, 'School inquiry not found');
    }
    if (inq.status === 'provisioned' && inq.provisioned_school_id) {
      throw new ApiError(409, 'This inquiry has already been provisioned');
    }

    const adminName = adminNameOverride || inq.contact_name;
    const adminEmail = (adminEmailOverride || inq.contact_email).toLowerCase();
    const adminPhone = adminPhoneOverride || inq.contact_phone;

    const schoolRes = await client.query(
      `INSERT INTO schools (name, code, email, phone)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, code, email, phone, created_at`,
      [inq.school_name, schoolCode, adminEmail, adminPhone]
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
        slug,
        customDomain,
        `${inq.school_name} • ${inq.city}, ${inq.state}`,
        inq.board,
        inq.city,
        inq.state,
        primaryColor,
        `Welcome to ${inq.school_name}`,
        `Independent ${inq.board} campus portal serving ${inq.city}, ${inq.state}.`,
        `About ${inq.school_name}`,
        `${inq.school_name} (${inq.city}, ${inq.state}) operates on an isolated digital campus for admissions, attendance, fees, academics, and transport.`,
      ]
    );

    const admin = await upsertSchoolAdminUserTx(client, {
      schoolId: school.id,
      name: adminName,
      email: adminEmail,
      phone: adminPhone,
    });

    await client.query(`UPDATE schools SET primary_admin_user_id = $2 WHERE id = $1`, [
      school.id,
      admin.userId,
    ]);

    const { invitation, rawToken } = await createInviteInTx(client, {
      schoolId: school.id,
      invitedUserId: admin.userId,
      name: adminName,
      email: adminEmail,
      phone: adminPhone,
      designation: adminDesignation,
      isPrimaryAdmin: true,
      invitedByAdminId: reviewerPlatformAdminId,
      ipAddress,
    });

    await client.query(
      `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
       VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE)
       ON CONFLICT (school_id, name) DO NOTHING`,
      [school.id]
    );

    const license = await insertInitialLicenseForSchoolTx(client, {
      schoolId: school.id,
      planCode,
      updatedBy: reviewerPlatformAdminId,
    });

    const updatedInq = await client.query(
      `UPDATE school_inquiries
       SET status = 'provisioned',
           provisioned_school_id = $2,
           review_notes = COALESCE($3, review_notes),
           reviewed_by_platform_admin_id = $4,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [inquiryId, school.id, reviewNotes, reviewerPlatformAdminId]
    );

    await recordAuditLog(
      {
        schoolId: school.id,
        actorUserId: admin.userId,
        entityType: 'school',
        entityId: school.id,
        action: 'platform.school_provisioned',
        metadata: { inquiryId, schoolCode, slug, platformAdminId: reviewerPlatformAdminId },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      inquiry: updatedInq.rows[0],
      school,
      site: siteRes.rows[0],
      admin,
      license,
      invitation,
      inviteToken: rawToken,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const createPlatformSchoolTx = async ({
  schoolName,
  schoolCode,
  slug,
  board,
  city,
  state,
  customDomain = null,
  adminName,
  adminEmail = null,
  adminPhone = null,
  adminDesignation = 'Principal / School Admin',
  planCode = 'starter',
  startsAt = null,
  endsAt = null,
  platformAdminId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const schoolRes = await client.query(
      `INSERT INTO schools (name, code, email, phone)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, code, email, phone, created_at`,
      [schoolName, schoolCode, adminEmail, adminPhone]
    );
    const school = schoolRes.rows[0];

    const siteRes = await client.query(
      `INSERT INTO school_sites (
         school_id, slug, custom_domain, tagline, board, city, state,
         hero_heading, hero_subheading, about_heading, about_text
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        school.id,
        slug,
        customDomain,
        `${schoolName} • ${city}, ${state}`,
        board,
        city,
        state,
        `Welcome to ${schoolName}`,
        `Independent ${board} portal serving ${city}, ${state}.`,
        `About ${schoolName}`,
        `${schoolName} operates an isolated school workspace.`,
      ]
    );

    const admin = await upsertSchoolAdminUserTx(client, {
      schoolId: school.id,
      name: adminName,
      email: adminEmail,
      phone: adminPhone,
    });

    await client.query(`UPDATE schools SET primary_admin_user_id = $2 WHERE id = $1`, [
      school.id,
      admin.userId,
    ]);

    const { invitation, rawToken } = await createInviteInTx(client, {
      schoolId: school.id,
      invitedUserId: admin.userId,
      name: adminName,
      email: adminEmail,
      phone: adminPhone,
      designation: adminDesignation,
      isPrimaryAdmin: true,
      invitedByAdminId: platformAdminId,
      ipAddress,
    });

    await client.query(
      `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
       VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE)
       ON CONFLICT (school_id, name) DO NOTHING`,
      [school.id]
    );

    const plan = await findPlanByCode(planCode, client);
    if (!plan) {
      throw new ApiError(400, `Unknown plan code: ${planCode}`);
    }

    const startExpr = startsAt ? '$3::timestamptz' : 'NOW()';
    const endExpr = endsAt ? '$4::timestamptz' : "NOW() + INTERVAL '365 days'";
    const licParams = [
      school.id,
      plan.id,
      ...(startsAt ? [startsAt] : []),
      ...(endsAt ? [endsAt] : []),
    ];
    const nextIdx = licParams.length + 1;

    const licRes = await client.query(
      `INSERT INTO school_licenses (
         school_id, plan_id, starts_at, ends_at, grace_ends_at, status,
         max_students, max_storage_mb, feature_flags, status_reason, updated_by
       )
       VALUES (
         $1, $2, ${startExpr}, ${endExpr}, (${endExpr}) + INTERVAL '7 days',
         'active', $${nextIdx}, $${nextIdx + 1}, $${nextIdx + 2}::jsonb,
         'Initial license issued on school creation', $${nextIdx + 3}
       )
       RETURNING *`,
      [
        ...licParams,
        plan.default_max_students,
        plan.default_max_storage_mb,
        JSON.stringify(plan.features || {}),
        platformAdminId,
      ]
    );

    await recordAuditLog(
      {
        schoolId: school.id,
        actorUserId: admin.userId,
        entityType: 'school',
        entityId: school.id,
        action: 'platform.school_created',
        metadata: { schoolCode, slug, platformAdminId },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      school,
      site: siteRes.rows[0],
      admin,
      license: licRes.rows[0],
      invitation,
      inviteToken: rawToken,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const addSchoolAdminForPlatformTx = async ({
  schoolId,
  name,
  email = null,
  phone = null,
  platformAdminId,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sch = await client.query(`SELECT id, code FROM schools WHERE id = $1`, [schoolId]);
    if (!sch.rows[0]) {
      throw new ApiError(404, 'School not found');
    }

    await assertSchoolSeatLimitTx(client, { schoolId, seatType: 'admin' });

    const admin = await upsertSchoolAdminUserTx(client, {
      schoolId,
      name,
      email,
      phone,
    });

    await recordAuditLog(
      {
        schoolId,
        actorUserId: admin.userId,
        entityType: 'user',
        entityId: admin.userId,
        action: 'platform.school_admin_added',
        metadata: { platformAdminId },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return { school: sch.rows[0], admin };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const upsertSchoolLicense = async ({
  schoolId,
  planCode,
  startsAt,
  endsAt,
  graceEndsAt = null,
  status,
  maxStudents,
  maxTeachers,
  maxAdmins,
  maxStorageMb,
  billingCycle,
  customPricePaise,
  paymentStatus,
  featureFlags,
  statusReason = null,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sch = await client.query(`SELECT id FROM schools WHERE id = $1`, [schoolId]);
    if (!sch.rows[0]) {
      throw new ApiError(404, 'School not found');
    }
    const plan = await findPlanByCode(planCode, client);
    if (!plan) {
      throw new ApiError(400, `Unknown plan code: ${planCode}`);
    }

    const prevRes = await client.query(
      `SELECT sl.*, p.code AS plan_code
       FROM school_licenses sl
       LEFT JOIN plans p ON p.id = sl.plan_id
       WHERE sl.school_id = $1
       LIMIT 1`,
      [schoolId]
    );
    const beforeState = prevRes.rows[0] || null;

    const { rows } = await client.query(
      `INSERT INTO school_licenses (
         school_id, plan_id, starts_at, ends_at, grace_ends_at, status,
         max_students, max_teachers, max_admins, max_storage_mb,
         billing_cycle, price_paise, custom_price_paise, payment_status,
         feature_flags, status_reason, updated_by, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, $17, NOW())
       ON CONFLICT (school_id) DO UPDATE SET
         plan_id = EXCLUDED.plan_id,
         starts_at = EXCLUDED.starts_at,
         ends_at = EXCLUDED.ends_at,
         grace_ends_at = EXCLUDED.grace_ends_at,
         status = EXCLUDED.status,
         max_students = EXCLUDED.max_students,
         max_teachers = EXCLUDED.max_teachers,
         max_admins = EXCLUDED.max_admins,
         max_storage_mb = EXCLUDED.max_storage_mb,
         billing_cycle = EXCLUDED.billing_cycle,
         price_paise = EXCLUDED.price_paise,
         custom_price_paise = EXCLUDED.custom_price_paise,
         payment_status = EXCLUDED.payment_status,
         feature_flags = EXCLUDED.feature_flags,
         status_reason = EXCLUDED.status_reason,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING *`,
      [
        schoolId,
        plan.id,
        startsAt,
        endsAt,
        graceEndsAt,
        status,
        maxStudents ?? plan.default_max_students,
        maxTeachers ?? beforeState?.max_teachers ?? plan.max_teachers ?? 50,
        maxAdmins ?? beforeState?.max_admins ?? plan.max_admins ?? 3,
        maxStorageMb ?? plan.default_max_storage_mb,
        billingCycle ?? beforeState?.billing_cycle ?? plan.billing_cycle ?? 'annual',
        plan.price_paise ?? 0,
        customPricePaise !== undefined ? customPricePaise : (beforeState?.custom_price_paise ?? null),
        paymentStatus ?? beforeState?.payment_status ?? 'paid',
        JSON.stringify(featureFlags ?? plan.features ?? {}),
        statusReason,
        platformAdminId,
      ]
    );

    await client.query(
      `INSERT INTO license_history (
         school_id, license_id, action, reason, previous_plan_id, new_plan_id,
         previous_snapshot, new_snapshot, changed_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
      [
        schoolId,
        rows[0].id,
        beforeState ? 'status_changed' : 'created',
        statusReason,
        beforeState?.plan_id || null,
        rows[0].plan_id,
        beforeState ? JSON.stringify(beforeState) : null,
        JSON.stringify(rows[0]),
        platformAdminId,
      ]
    );

    await recordAuditLog(
      {
        schoolId,
        actorUserId: null,
        entityType: 'school_license',
        entityId: Number(rows[0].id),
        action: beforeState ? 'platform.license_updated' : 'platform.license_assigned',
        metadata: {
          platformAdminId,
          reason: statusReason || null,
          before: beforeState
            ? {
                planCode: beforeState.plan_code,
                status: beforeState.status,
                endsAt: beforeState.ends_at,
                maxStudents: beforeState.max_students,
                maxStorageMb: beforeState.max_storage_mb,
              }
            : null,
          after: {
            planCode: plan.code,
            status: rows[0].status,
            endsAt: rows[0].ends_at,
            maxStudents: rows[0].max_students,
            maxStorageMb: rows[0].max_storage_mb,
          },
        },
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

export const patchSchoolLicenseStatus = async ({
  schoolId,
  status,
  endsAt,
  graceEndsAt,
  maxStudents,
  maxStorageMb,
  statusReason,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevRes = await client.query(
      `SELECT id, status, ends_at, max_students, max_storage_mb
       FROM school_licenses
       WHERE school_id = $1
       LIMIT 1`,
      [schoolId]
    );
    const beforeState = prevRes.rows[0] || null;
    if (!beforeState) {
      throw new ApiError(404, 'License not found for this school');
    }

    const { rows } = await client.query(
      `UPDATE school_licenses
       SET status = $2,
           ends_at = COALESCE($3::timestamptz, ends_at),
           grace_ends_at = CASE WHEN $4 THEN $5::timestamptz ELSE grace_ends_at END,
           max_students = COALESCE($6, max_students),
           max_storage_mb = COALESCE($7, max_storage_mb),
           status_reason = COALESCE($8, status_reason),
           updated_by = $9,
           updated_at = NOW()
       WHERE school_id = $1
       RETURNING *`,
      [
        schoolId,
        status,
        endsAt ?? null,
        graceEndsAt !== undefined,
        graceEndsAt ?? null,
        maxStudents ?? null,
        maxStorageMb ?? null,
        statusReason ?? null,
        platformAdminId,
      ]
    );

    await recordAuditLog(
      {
        schoolId,
        actorUserId: null,
        entityType: 'school_license',
        entityId: Number(rows[0].id),
        action: 'platform.license_status_changed',
        metadata: {
          platformAdminId,
          reason: statusReason || null,
          before: { status: beforeState.status, endsAt: beforeState.ends_at },
          after: { status: rows[0].status, endsAt: rows[0].ends_at },
        },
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

export const findAllOnboardedSchoolsForOwner = async () => {
  const { rows } = await pool.query(
    `SELECT s.id, s.name, s.code, s.email, s.phone, s.created_at,
            s.verification_status,
            s.account_manager_admin_id, s.account_manager_name,
            s.account_manager_email, s.account_manager_phone,
            ss.slug, ss.custom_domain, ss.board, ss.city, ss.state,
            sl.status AS license_status, sl.starts_at AS license_starts_at,
            sl.ends_at AS license_ends_at, sl.grace_ends_at,
            sl.next_due_at, sl.next_due_amount_paise, sl.preferred_payment_mode,
            sl.max_students, sl.max_teachers, sl.max_admins, sl.max_storage_mb,
            sl.billing_cycle, sl.price_paise, sl.custom_price_paise, sl.payment_status,
            sl.feature_flags,
            p.code AS plan_code, p.name AS plan_name,
            (SELECT COUNT(*)::int FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS active_students,
            (SELECT COUNT(*)::int FROM teachers t WHERE t.school_id = s.id AND t.status = 'active') AS active_teachers,
            (SELECT COUNT(*)::int FROM staff sf WHERE sf.school_id = s.id AND sf.status = 'active') AS active_staff,
            (SELECT COUNT(*)::int FROM user_school_roles usr WHERE usr.school_id = s.id AND usr.role = 'admin' AND usr.is_active = TRUE) AS school_admins_count,
            (SELECT u.name FROM user_school_roles usr JOIN users u ON u.id = usr.user_id WHERE usr.school_id = s.id AND usr.role = 'admin' AND usr.is_active = TRUE ORDER BY usr.created_at ASC LIMIT 1) AS primary_admin_name,
            (SELECT COALESCE(u.email, u.phone) FROM user_school_roles usr JOIN users u ON u.id = usr.user_id WHERE usr.school_id = s.id AND usr.role = 'admin' AND usr.is_active = TRUE ORDER BY usr.created_at ASC LIMIT 1) AS primary_admin_contact,
            (SELECT COUNT(*)::int FROM support_tickets tk WHERE tk.school_id = s.id AND tk.status IN ('open', 'in_progress')) AS open_tickets_count,
            (SELECT COUNT(*)::int FROM error_events ee WHERE ee.school_id = s.id AND ee.status_code >= 500 AND ee.created_at >= NOW() - INTERVAL '7 days') AS crashes_7d_count,
            lb.paid_at AS last_paid_at,
            lb.amount_paise AS last_amount_paise,
            lb.payment_mode AS last_payment_mode
     FROM schools s
     LEFT JOIN school_sites ss ON ss.school_id = s.id
     LEFT JOIN school_licenses sl ON sl.school_id = s.id
     LEFT JOIN plans p ON p.id = sl.plan_id
     LEFT JOIN LATERAL (
       SELECT paid_at, amount_paise, payment_mode
       FROM school_billing_history sbh
       WHERE sbh.school_id = s.id AND sbh.payment_status = 'paid'
       ORDER BY sbh.paid_at DESC
       LIMIT 1
     ) lb ON TRUE
     ORDER BY s.created_at DESC`
  );
  return rows;
};

export const findSchoolUsageAndSnapshots = async (schoolId) => {
  const sch = await pool.query(
    `SELECT s.id, s.name, s.code,
            (SELECT COUNT(*)::int FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS active_students,
            (SELECT COUNT(*)::int FROM teachers t WHERE t.school_id = s.id AND t.status = 'active') AS active_teachers,
            (SELECT COUNT(*)::int FROM staff sf WHERE sf.school_id = s.id AND sf.status = 'active') AS active_staff,
            sl.max_students, sl.max_storage_mb, sl.status AS license_status, sl.ends_at
     FROM schools s
     LEFT JOIN school_licenses sl ON sl.school_id = s.id
     WHERE s.id = $1`,
    [schoolId]
  );
  if (!sch.rows[0]) {
    throw new ApiError(404, 'School not found');
  }

  const snapshots = await pool.query(
    `SELECT id, snapshot_date, active_students, active_teachers, active_staff,
            api_requests_count, storage_used_mb, created_at
     FROM usage_snapshots
     WHERE school_id = $1
     ORDER BY snapshot_date DESC
     LIMIT 30`,
    [schoolId]
  );

  return { current: sch.rows[0], snapshots: snapshots.rows };
};

export const captureSchoolUsageSnapshot = async (schoolId, apiRequestsCount = 0) => {
  const { rows } = await pool.query(
    `INSERT INTO usage_snapshots (
       school_id, snapshot_date, active_students, active_teachers, active_staff, api_requests_count
     )
     SELECT
       s.id,
       CURRENT_DATE,
       (SELECT COUNT(*)::int FROM students st WHERE st.school_id = s.id AND st.status = 'active'),
       (SELECT COUNT(*)::int FROM teachers t WHERE t.school_id = s.id AND t.status = 'active'),
       (SELECT COUNT(*)::int FROM staff sf WHERE sf.school_id = s.id AND sf.status = 'active'),
       $2
     FROM schools s
     WHERE s.id = $1
     ON CONFLICT (school_id, snapshot_date) DO UPDATE SET
       active_students = EXCLUDED.active_students,
       active_teachers = EXCLUDED.active_teachers,
       active_staff = EXCLUDED.active_staff,
       api_requests_count = usage_snapshots.api_requests_count + EXCLUDED.api_requests_count
     RETURNING *`,
    [schoolId, apiRequestsCount]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'School not found');
  }
  return rows[0];
};

export const recordErrorEvent = async (
  { schoolId = null, route, method, statusCode, message, requestId = null },
  db = pool
) => {
  const { rows } = await db.query(
    `INSERT INTO error_events (school_id, route, method, status_code, message, request_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [schoolId, String(route).slice(0, 255), String(method).slice(0, 16), statusCode, message, requestId]
  );
  return rows[0];
};

export const findErrorEvents = async ({ schoolId = null, statusCode = null, limit = 50 } = {}) => {
  const clauses = [];
  const params = [];
  if (schoolId) {
    params.push(schoolId);
    clauses.push(`ee.school_id = $${params.length}`);
  }
  if (statusCode) {
    params.push(statusCode);
    clauses.push(`ee.status_code = $${params.length}`);
  }
  params.push(limit);
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT ee.*, s.code AS school_code, s.name AS school_name
     FROM error_events ee
     LEFT JOIN schools s ON s.id = ee.school_id
     ${where}
     ORDER BY ee.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return rows;
};

export const insertSupportAccessLog = async (
  { platformAdminId, schoolId, targetResource, reason, ipAddress = null, userAgent = null },
  db = pool
) => {
  const { rows } = await db.query(
    `INSERT INTO support_access_logs (
       platform_admin_id, school_id, target_resource, reason, ip_address, user_agent
     )
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [platformAdminId, schoolId, targetResource, reason, ipAddress, userAgent]
  );
  return rows[0];
};

export const findSupportAccessLogs = async ({ schoolId = null, limit = 100 } = {}) => {
  const params = [];
  const where = schoolId ? ((params.push(schoolId), `WHERE sal.school_id = $1`)) : '';
  params.push(limit);
  const { rows } = await pool.query(
    `SELECT sal.*, pa.email AS platform_admin_email, pa.name AS platform_admin_name,
            s.code AS school_code, s.name AS school_name
     FROM support_access_logs sal
     JOIN platform_admins pa ON pa.id = sal.platform_admin_id
     JOIN schools s ON s.id = sal.school_id
     ${where}
     ORDER BY sal.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return rows;
};

export const findSupportSchoolReadOnlyView = async (schoolId, db = pool) => {
  const { rows } = await db.query(
    `SELECT s.id, s.name, s.code, s.email, s.phone, s.created_at,
            ss.slug, ss.custom_domain, ss.board, ss.city, ss.state,
            sl.status AS license_status, sl.starts_at AS license_starts_at,
            sl.ends_at AS license_ends_at, sl.max_students, sl.max_storage_mb,
            p.code AS plan_code,
            (SELECT COUNT(*)::int FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS active_students,
            (SELECT COUNT(*)::int FROM teachers t WHERE t.school_id = s.id AND t.status = 'active') AS active_teachers,
            (SELECT COUNT(*)::int FROM staff sf WHERE sf.school_id = s.id AND sf.status = 'active') AS active_staff,
            (SELECT COUNT(*)::int FROM onboarding_applications oa WHERE oa.school_id = s.id AND oa.status IN ('pending', 'verified')) AS pending_applications
     FROM schools s
     LEFT JOIN school_sites ss ON ss.school_id = s.id
     LEFT JOIN school_licenses sl ON sl.school_id = s.id
     LEFT JOIN plans p ON p.id = sl.plan_id
     WHERE s.id = $1
     LIMIT 1`,
    [schoolId]
  );
  return rows[0] || null;
};

export const updateSchoolAccountManager = async ({
  schoolId,
  accountManagerAdminId = null,
  accountManagerName,
  accountManagerEmail = null,
  accountManagerPhone = null,
  platformAdminId = null,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prev = await client.query(
      `SELECT id, name, code, account_manager_name, account_manager_email, account_manager_phone
       FROM schools WHERE id = $1 LIMIT 1`,
      [schoolId]
    );
    if (!prev.rows[0]) {
      throw new ApiError(404, 'School not found');
    }

    const { rows } = await client.query(
      `UPDATE schools
       SET account_manager_admin_id = $2,
           account_manager_name = $3,
           account_manager_email = $4,
           account_manager_phone = $5
       WHERE id = $1
       RETURNING id, name, code, account_manager_admin_id, account_manager_name,
                 account_manager_email, account_manager_phone`,
      [schoolId, accountManagerAdminId, accountManagerName, accountManagerEmail, accountManagerPhone]
    );

    await recordAuditLog(
      {
        schoolId,
        actorUserId: null,
        entityType: 'school',
        entityId: Number(schoolId),
        action: 'platform.account_manager_updated',
        metadata: {
          platformAdminId,
          before: {
            accountManagerName: prev.rows[0].account_manager_name,
            accountManagerEmail: prev.rows[0].account_manager_email,
          },
          after: {
            accountManagerName: rows[0].account_manager_name,
            accountManagerEmail: rows[0].account_manager_email,
          },
        },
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

export const updatePlatformSchoolProfileTx = async ({
  schoolId,
  name,
  email,
  phone,
  slug,
  customDomain,
  board,
  city,
  state,
  udiseCode,
  affiliationNumber,
  addressLine,
  pinCode,
  registrationType,
  registrationName,
  registrationNumber,
  panNumber,
  gstin,
  websiteUrl,
  estimatedStudents,
  estimatedTeachers,
  secondaryContactName,
  secondaryContactEmail,
  secondaryContactPhone,
  authorizedPersonName,
  authorizedPersonDesignation,
  authorizedPersonPhone,
  authorizedPersonEmail,
  billingContactName,
  billingContactEmail,
  billingContactPhone,
  reason,
  platformAdminId,
  ipAddress = null,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevRes = await client.query(
      `SELECT s.*,
              ss.slug, ss.custom_domain, ss.board,
              COALESCE(s.city, ss.city) AS city,
              COALESCE(s.state, ss.state) AS state
       FROM schools s
       LEFT JOIN school_sites ss ON ss.school_id = s.id
       WHERE s.id = $1
       LIMIT 1`,
      [schoolId]
    );
    const beforeState = prevRes.rows[0];
    if (!beforeState) {
      throw new ApiError(404, 'School not found');
    }

    const schoolFieldMap = {
      name,
      email,
      phone,
      udise_code: udiseCode,
      affiliation_number: affiliationNumber,
      address_line: addressLine,
      city,
      state,
      pin_code: pinCode,
      registration_type: registrationType,
      registration_name: registrationName,
      registration_number: registrationNumber,
      pan_number: panNumber,
      gstin,
      website_url: websiteUrl,
      estimated_students: estimatedStudents,
      estimated_teachers: estimatedTeachers,
      secondary_contact_name: secondaryContactName,
      secondary_contact_email: secondaryContactEmail,
      secondary_contact_phone: secondaryContactPhone,
      authorized_person_name: authorizedPersonName,
      authorized_person_designation: authorizedPersonDesignation,
      authorized_person_phone: authorizedPersonPhone,
      authorized_person_email: authorizedPersonEmail,
      billing_contact_name: billingContactName,
      billing_contact_email: billingContactEmail,
      billing_contact_phone: billingContactPhone,
    };

    const setClauses = ['updated_at = NOW()'];
    const schoolParams = [schoolId];
    for (const [col, val] of Object.entries(schoolFieldMap)) {
      if (val !== undefined) {
        schoolParams.push(val);
        setClauses.push(`${col} = $${schoolParams.length}`);
      }
    }

    const updatedSchoolRes = await client.query(
      `UPDATE schools SET ${setClauses.join(', ')} WHERE id = $1 RETURNING *`,
      schoolParams
    );

    const updatedSiteRes = await client.query(
      `UPDATE school_sites
       SET slug = COALESCE($2, slug),
           custom_domain = CASE WHEN $3 THEN $4 ELSE custom_domain END,
           board = COALESCE($5, board),
           city = COALESCE($6, city),
           state = COALESCE($7, state),
           updated_at = NOW()
       WHERE school_id = $1
       RETURNING slug, custom_domain, board, city, state`,
      [
        schoolId,
        slug ?? null,
        customDomain !== undefined,
        customDomain ?? null,
        board ?? null,
        city ?? null,
        state ?? null,
      ]
    );

    const afterState = {
      ...updatedSchoolRes.rows[0],
      ...(updatedSiteRes.rows[0] || {}),
    };

    await recordAuditLog(
      {
        schoolId,
        actorUserId: null,
        entityType: 'school',
        entityId: Number(schoolId),
        action: 'platform.school_profile_updated',
        metadata: {
          platformAdminId,
          reason,
          before: beforeState,
          after: afterState,
        },
        ipAddress,
      },
      client
    );

    await insertPlatformAuditLogTx(client, {
      actorPlatformAdminId: platformAdminId,
      schoolId: Number(schoolId),
      entityType: 'school',
      entityId: Number(schoolId),
      action: 'platform.school_profile_updated',
      reason,
      beforeState,
      afterState,
      ipAddress,
    });

    await client.query('COMMIT');
    return afterState;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findSchoolAuditAndActivityLogs = async (schoolId) => {
  const sch = await pool.query(`SELECT id FROM schools WHERE id = $1 LIMIT 1`, [schoolId]);
  if (!sch.rows[0]) {
    throw new ApiError(404, 'School not found');
  }

  const { rows } = await pool.query(
    `SELECT * FROM (
       SELECT 'platform-audit-' || pal.id::text AS id,
              'platform_audit' AS source,
              pal.action,
              COALESCE(pa.name || ' (' || pa.email || ')', 'Platform System') AS actor_name,
              pal.reason,
              pal.before_state,
              pal.after_state,
              pal.ip_address,
              pal.created_at
       FROM platform_audit_logs pal
       LEFT JOIN platform_admins pa ON pa.id = pal.actor_platform_admin_id
       WHERE pal.school_id = $1
       UNION ALL
       SELECT 'audit-' || al.id::text AS id,
              'audit' AS source,
              al.action,
              COALESCE(u.name, 'Platform Admin #' || COALESCE(al.metadata->>'platformAdminId', 'system')) AS actor_name,
              al.metadata->>'reason' AS reason,
              al.metadata->'before' AS before_state,
              al.metadata->'after' AS after_state,
              al.ip_address,
              al.created_at
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       WHERE al.school_id = $1
       UNION ALL
       SELECT 'support-' || sal.id::text AS id,
              'support_access' AS source,
              'platform.support_read_only_view' AS action,
              pa.name || ' (' || pa.email || ')' AS actor_name,
              sal.reason,
              NULL::jsonb AS before_state,
              jsonb_build_object('targetResource', sal.target_resource) AS after_state,
              sal.ip_address,
              sal.created_at
       FROM support_access_logs sal
       JOIN platform_admins pa ON pa.id = sal.platform_admin_id
       WHERE sal.school_id = $1
     ) timeline
     ORDER BY created_at DESC
     LIMIT 120`,
    [schoolId]
  );

  return rows;
};

export const exportSchoolDataBundle = async (schoolId) => {
  const [details, auditLogs] = await Promise.all([
    findSchoolFullDetails(schoolId),
    findSchoolAuditAndActivityLogs(schoolId),
  ]);

  const sanitizedAdmins = (details.admins || []).map((a) => ({
    id: a.id,
    name: a.name,
    email: a.email,
    phone: a.phone,
    isActive: a.is_active,
    assignedAt: a.assigned_at,
  }));

  return {
    exportedAt: new Date().toISOString(),
    school: details.school,
    admins: sanitizedAdmins,
    verificationChecks: details.verificationChecks || [],
    documents: details.documents || [],
    usageSummary: details.usage,
    usageSnapshots: details.snapshots,
    billingHistory: details.purchases,
    supportTickets: details.tickets,
    recentErrors: details.recentErrors,
    auditHistory: auditLogs,
  };
};

export const recordSchoolPurchaseTx = async ({
  schoolId,
  planCode = null,
  invoiceNumber,
  amountPaise,
  paymentMode,
  paymentStatus = 'paid',
  paymentReference = null,
  billingPeriodStart = null,
  billingPeriodEnd = null,
  paidAt = null,
  nextDueAt = null,
  nextDueAmountPaise = null,
  notes = null,
  recordedBy,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sch = await client.query(
      `SELECT id, state, gstin FROM schools WHERE id = $1`,
      [schoolId]
    );
    if (!sch.rows[0]) {
      throw new ApiError(404, 'School not found');
    }

    const settingsRes = await client
      .query(`SELECT platform_gstin, platform_state FROM platform_settings WHERE id = 1 LIMIT 1`)
      .catch(() => ({ rows: [] }));
    const settings = settingsRes.rows[0] || {};
    const gst = computeGstBreakdown({
      amountPaise,
      gstRateBps: 1800,
      schoolState: sch.rows[0].state,
      platformState: settings.platform_state || 'Bihar',
    });

    const licRes = await client.query(
      `SELECT id, plan_id FROM school_licenses WHERE school_id = $1 LIMIT 1`,
      [schoolId]
    );
    const license = licRes.rows[0] || null;

    let planId = license?.plan_id || null;
    if (planCode) {
      const plan = await findPlanByCode(planCode, client);
      if (!plan) {
        throw new ApiError(400, `Unknown plan code: ${planCode}`);
      }
      planId = plan.id;
    }

    const { rows } = await client.query(
      `INSERT INTO school_billing_history (
         school_id, license_id, plan_id, invoice_number, amount_paise, payment_mode,
         payment_status, payment_reference, billing_period_start, billing_period_end,
         paid_at, next_due_at, notes, recorded_by,
         taxable_amount_paise, gst_rate_bps, cgst_paise, sgst_paise, igst_paise,
         school_gstin, platform_gstin
       )
       VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
         COALESCE($11::timestamptz, NOW()), $12, $13, $14,
         $15, $16, $17, $18, $19, $20, $21
       )
       RETURNING *`,
      [
        schoolId,
        license?.id || null,
        planId,
        invoiceNumber,
        amountPaise,
        paymentMode,
        paymentStatus,
        paymentReference,
        billingPeriodStart,
        billingPeriodEnd,
        paidAt,
        nextDueAt,
        notes,
        recordedBy,
        gst.taxableAmountPaise,
        gst.gstRateBps,
        gst.cgstPaise,
        gst.sgstPaise,
        gst.igstPaise,
        sch.rows[0].gstin || null,
        settings.platform_gstin || null,
      ]
    );

    if (license) {
      await client.query(
        `UPDATE school_licenses
         SET plan_id = COALESCE($2, plan_id),
             next_due_at = COALESCE($3::timestamptz, next_due_at),
             next_due_amount_paise = CASE WHEN $4 THEN $5::bigint ELSE next_due_amount_paise END,
             preferred_payment_mode = $6,
             ends_at = COALESCE($7::timestamptz, ends_at),
             updated_by = $8,
             updated_at = NOW()
         WHERE id = $1`,
        [
          license.id,
          planId,
          nextDueAt,
          nextDueAmountPaise !== undefined && nextDueAmountPaise !== null,
          nextDueAmountPaise ?? null,
          paymentMode,
          billingPeriodEnd,
          recordedBy,
        ]
      );
    }

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findSchoolBillingHistory = async ({
  schoolId = null,
  paymentMode = null,
  paymentStatus = null,
  limit = 50,
} = {}) => {
  const clauses = [];
  const params = [];
  if (schoolId) {
    params.push(schoolId);
    clauses.push(`sbh.school_id = $${params.length}`);
  }
  if (paymentMode) {
    params.push(paymentMode);
    clauses.push(`sbh.payment_mode = $${params.length}`);
  }
  if (paymentStatus) {
    params.push(paymentStatus);
    clauses.push(`sbh.payment_status = $${params.length}`);
  }
  params.push(limit);
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT sbh.*, s.name AS school_name, s.code AS school_code,
            p.code AS plan_code, p.name AS plan_name,
            pa.name AS recorded_by_name, sl.next_due_at AS current_next_due_at
     FROM school_billing_history sbh
     JOIN schools s ON s.id = sbh.school_id
     LEFT JOIN plans p ON p.id = sbh.plan_id
     LEFT JOIN platform_admins pa ON pa.id = sbh.recorded_by
     LEFT JOIN school_licenses sl ON sl.school_id = sbh.school_id
     ${where}
     ORDER BY sbh.paid_at DESC, sbh.id DESC
     LIMIT $${params.length}`,
    params
  );
  return rows;
};

export const insertSupportTicket = async ({
  ticketCode,
  schoolId,
  raisedByUserId = null,
  raisedByName,
  raisedByContact = null,
  category = 'bug',
  priority = 'medium',
  subject,
  description,
}) => {
  const sch = await pool.query(`SELECT id FROM schools WHERE id = $1`, [schoolId]);
  if (!sch.rows[0]) {
    throw new ApiError(404, 'School not found');
  }
  const { rows } = await pool.query(
    `INSERT INTO support_tickets (
       ticket_code, school_id, raised_by_user_id, raised_by_name,
       raised_by_contact, category, priority, subject, description
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      ticketCode,
      schoolId,
      raisedByUserId,
      raisedByName,
      raisedByContact,
      category,
      priority,
      subject,
      description,
    ]
  );
  return rows[0];
};

export const findSupportTickets = async ({
  schoolId = null,
  status = null,
  priority = null,
  limit = 50,
} = {}) => {
  const clauses = [];
  const params = [];
  if (schoolId) {
    params.push(schoolId);
    clauses.push(`st.school_id = $${params.length}`);
  }
  if (status) {
    params.push(status);
    clauses.push(`st.status = $${params.length}`);
  }
  if (priority) {
    params.push(priority);
    clauses.push(`st.priority = $${params.length}`);
  }
  params.push(limit);
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT st.*, s.name AS school_name, s.code AS school_code,
            pa.name AS assigned_to_name, pa.email AS assigned_to_email
     FROM support_tickets st
     JOIN schools s ON s.id = st.school_id
     LEFT JOIN platform_admins pa ON pa.id = st.assigned_to_platform_admin_id
     ${where}
     ORDER BY
       CASE st.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'resolved' THEN 2 ELSE 3 END,
       CASE st.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
       st.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return rows;
};

export const updateSupportTicket = async ({
  ticketId,
  status = null,
  priority = null,
  assignedToPlatformAdminId,
  resolutionNotes,
}) => {
  const { rows } = await pool.query(
    `UPDATE support_tickets
     SET status = COALESCE($2, status),
         priority = COALESCE($3, priority),
         assigned_to_platform_admin_id = CASE WHEN $4 THEN $5 ELSE assigned_to_platform_admin_id END,
         resolution_notes = CASE WHEN $6 THEN $7 ELSE resolution_notes END,
         resolved_at = CASE
           WHEN $2 IN ('resolved', 'closed') AND resolved_at IS NULL THEN NOW()
           WHEN $2 IN ('open', 'in_progress') THEN NULL
           ELSE resolved_at
         END,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      ticketId,
      status,
      priority,
      assignedToPlatformAdminId !== undefined,
      assignedToPlatformAdminId ?? null,
      resolutionNotes !== undefined,
      resolutionNotes ?? null,
    ]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Support ticket not found');
  }
  return rows[0];
};

export const findSchoolFullDetails = async (schoolId) => {
  const sch = await pool.query(
    `SELECT s.id, s.name, s.code, s.email, s.phone, s.created_at, s.updated_at,
            s.udise_code, s.affiliation_number, s.address_line, s.pin_code,
            s.registration_type, s.registration_name, s.registration_number,
            s.pan_number, s.gstin, s.website_url,
            s.estimated_students, s.estimated_teachers,
            s.secondary_contact_name, s.secondary_contact_email, s.secondary_contact_phone,
            s.authorized_person_name, s.authorized_person_designation,
            s.authorized_person_phone, s.authorized_person_email,
            s.billing_contact_name, s.billing_contact_email, s.billing_contact_phone,
            s.verification_status, s.rejection_reason, s.verified_by, s.verified_at,
            vpa.name AS verified_by_name,
            s.account_manager_admin_id, s.account_manager_name,
            s.account_manager_email, s.account_manager_phone,
            ss.slug, ss.custom_domain, ss.board,
            COALESCE(s.city, ss.city) AS city,
            COALESCE(s.state, ss.state) AS state,
            sl.id AS license_id, sl.status AS license_status, sl.starts_at AS license_starts_at,
            sl.ends_at AS license_ends_at, sl.grace_ends_at, sl.suspended_at,
            sl.next_due_at, sl.next_due_amount_paise, sl.preferred_payment_mode,
            sl.max_students, sl.max_teachers, sl.max_admins, sl.max_storage_mb,
            sl.billing_cycle, sl.price_paise, sl.custom_price_paise, sl.payment_status,
            sl.feature_flags, sl.status_reason,
            p.code AS plan_code, p.name AS plan_name, p.features AS plan_features,
            p.price_paise AS plan_price_paise
     FROM schools s
     LEFT JOIN platform_admins vpa ON vpa.id = s.verified_by
     LEFT JOIN school_sites ss ON ss.school_id = s.id
     LEFT JOIN school_licenses sl ON sl.school_id = s.id
     LEFT JOIN plans p ON p.id = sl.plan_id
     WHERE s.id = $1
     LIMIT 1`,
    [schoolId]
  );
  if (!sch.rows[0]) {
    throw new ApiError(404, 'School not found');
  }

  // Ensure canonical 6 verification check rows exist for every school
  const existingChecks = await pool.query(
    `SELECT id FROM school_verification_checks WHERE school_id = $1 LIMIT 1`,
    [schoolId]
  );
  if (existingChecks.rows.length === 0) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await seedVerificationChecksTx(client, { schoolId });
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const [
    adminsRes,
    countsRes,
    purchases,
    tickets,
    recentErrors,
    snapshotsRes,
    checksRes,
    docsRes,
    licHistoryRes,
    moduleOverridesRes,
    centralModulesRes,
  ] = await Promise.all([
      pool.query(
        `SELECT u.id, u.name, u.email, u.phone, u.is_active,
                u.totp_enabled, u.must_setup_2fa, u.onboarding_status, u.activated_at,
                usr.created_at AS assigned_at,
                (s.primary_admin_user_id = u.id) AS is_primary_admin
         FROM user_school_roles usr
         JOIN users u ON u.id = usr.user_id
         JOIN schools s ON s.id = usr.school_id
         WHERE usr.school_id = $1 AND usr.role = 'admin'
         ORDER BY (s.primary_admin_user_id = u.id) DESC, usr.created_at ASC`,
        [schoolId]
      ),
      pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM students st WHERE st.school_id = $1 AND st.status = 'active') AS active_students,
           (SELECT COUNT(*)::int FROM teachers t WHERE t.school_id = $1 AND t.status = 'active') AS active_teachers,
           (SELECT COUNT(*)::int FROM staff sf WHERE sf.school_id = $1 AND sf.status = 'active') AS active_staff,
           (SELECT COUNT(*)::int FROM user_school_roles usr WHERE usr.school_id = $1 AND usr.role = 'parent' AND usr.is_active = TRUE) AS active_parents,
           (SELECT COUNT(DISTINCT usr.user_id)::int FROM user_school_roles usr WHERE usr.school_id = $1 AND usr.is_active = TRUE) AS total_users`,
        [schoolId]
      ),
      findSchoolBillingHistory({ schoolId, limit: 50 }),
      findSupportTickets({ schoolId, limit: 50 }),
      findErrorEvents({ schoolId, limit: 25 }),
      pool.query(
        `SELECT id, snapshot_date, active_students, active_teachers, active_staff,
                api_requests_count, storage_used_mb, created_at
         FROM usage_snapshots
         WHERE school_id = $1
         ORDER BY snapshot_date DESC
         LIMIT 30`,
        [schoolId]
      ),
      pool.query(
        `SELECT svc.*, pa.name AS reviewer_name
         FROM school_verification_checks svc
         LEFT JOIN platform_admins pa ON pa.id = svc.reviewer_id
         WHERE svc.school_id = $1
         ORDER BY svc.id ASC`,
        [schoolId]
      ),
      pool.query(
        `SELECT sd.id, sd.inquiry_id, sd.school_id, sd.document_type, sd.storage_provider,
                sd.resource_type, sd.original_filename, sd.mime_type, sd.file_size_bytes,
                sd.review_status, sd.review_notes, sd.reviewed_at, sd.created_at,
                upa.name AS uploaded_by_name, rpa.name AS reviewed_by_name
         FROM school_documents sd
         LEFT JOIN platform_admins upa ON upa.id = sd.uploaded_by_admin_id
         LEFT JOIN platform_admins rpa ON rpa.id = sd.reviewed_by_admin_id
         WHERE sd.school_id = $1
         ORDER BY sd.created_at DESC, sd.id DESC`,
        [schoolId]
      ),
      pool.query(
        `SELECT lh.*, pp.name AS previous_plan_name, np.name AS new_plan_name,
                pa.name AS changed_by_name
         FROM license_history lh
         LEFT JOIN plans pp ON pp.id = lh.previous_plan_id
         LEFT JOIN plans np ON np.id = lh.new_plan_id
         LEFT JOIN platform_admins pa ON pa.id = lh.changed_by
         WHERE lh.school_id = $1
         ORDER BY lh.created_at DESC, lh.id DESC
         LIMIT 50`,
        [schoolId]
      ),
      pool.query(
        `SELECT smo.*, pa.name AS updated_by_name
         FROM school_module_overrides smo
         LEFT JOIN platform_admins pa ON pa.id = smo.updated_by
         WHERE smo.school_id = $1
         ORDER BY smo.module_code ASC`,
        [schoolId]
      ),
      pool.query(`SELECT * FROM modules ORDER BY category ASC, id ASC`),
    ]);

  return {
    school: sch.rows[0],
    admins: adminsRes.rows,
    verificationChecks: checksRes.rows,
    documents: docsRes.rows,
    licenseHistory: licHistoryRes.rows,
    moduleOverrides: moduleOverridesRes.rows,
    centralModules: centralModulesRes.rows,
    usage: countsRes.rows[0],
    snapshots: snapshotsRes.rows,
    purchases,
    tickets,
    recentErrors,
  };
};

export const escapeLikePattern = (input) =>
  String(input || '').replace(/[\\%_]/g, '\\$&');

export const computeNormalizedMrrPaise = (subscriptionRows = []) => {
  let totalMrr = 0;
  for (const row of subscriptionRows) {
    const amount = Number(row?.amount_paise ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const rawStart = row.billing_period_start || row.license_starts_at;
    const rawEnd = row.billing_period_end || row.license_ends_at;
    if (!rawStart || !rawEnd) {
      totalMrr += amount;
      continue;
    }
    const startMs = new Date(rawStart).getTime();
    const endMs = new Date(rawEnd).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      totalMrr += amount;
      continue;
    }
    const days = Math.max(1, Math.round((endMs - startMs) / 86400000));
    if (days >= 355 && days <= 375) {
      totalMrr += Math.round(amount / 12);
    } else if (days >= 175 && days <= 190) {
      totalMrr += Math.round(amount / 6);
    } else if (days >= 85 && days <= 95) {
      totalMrr += Math.round(amount / 3);
    } else if (days > 35) {
      totalMrr += Math.round(amount / (days / 30));
    } else {
      totalMrr += amount;
    }
  }
  return totalMrr;
};

export const buildPlatformNotificationItems = ({
  tickets = [],
  crashes = [],
  overdue = [],
  expiring = [],
  inquiries = [],
} = {}) => {
  const items = [];
  for (const row of tickets) {
    items.push({
      id: `ticket-${row.id}`,
      severity: row.priority === 'critical' || row.priority === 'high' ? 'danger' : 'warn',
      category: 'ticket',
      targetTab: 'tickets',
      schoolId: row.school_id,
      title: `[${row.ticket_code}] ${row.school_code}: ${row.subject}`,
      detail: `Priority: ${row.priority}`,
      createdAt: row.created_at,
    });
  }
  const seenCrashKeys = new Set();
  for (const row of crashes) {
    const dedupeKey = `${row.school_id ?? 'core'}:${row.status_code}:${row.method}:${row.route}`;
    if (seenCrashKeys.has(dedupeKey)) continue;
    seenCrashKeys.add(dedupeKey);
    const occ = Number(row.occurrences || 1);
    items.push({
      id: `crash-${dedupeKey}`,
      severity: 'danger',
      category: 'crash',
      targetTab: 'tickets',
      schoolId: row.school_id,
      title: `HTTP ${row.status_code} on ${row.school_code || 'Platform'}`,
      detail: `${row.method} ${row.route}${occ > 1 ? ` (${occ}x in 24h)` : ''} — ${row.message}`,
      createdAt: row.created_at,
    });
  }
  for (const row of overdue) {
    items.push({
      id: `overdue-${row.school_id}`,
      severity: 'danger',
      category: 'billing',
      targetTab: 'billing',
      schoolId: row.school_id,
      title: `Overdue Payment: ${row.name} (${row.code})`,
      detail: `Due since ${new Date(row.next_due_at).toLocaleDateString('en-IN')}`,
      createdAt: row.next_due_at,
    });
  }
  for (const row of expiring) {
    items.push({
      id: `expiring-${row.school_id}`,
      severity: 'warn',
      category: 'license',
      targetTab: 'schools',
      schoolId: row.school_id,
      title: `License Expiring Soon: ${row.name} (${row.code})`,
      detail: `Expires ${new Date(row.ends_at).toLocaleDateString('en-IN')}`,
      createdAt: row.ends_at,
    });
  }
  for (const row of inquiries) {
    items.push({
      id: `inquiry-${row.id}`,
      severity: 'info',
      category: 'lead',
      targetTab: 'leads',
      schoolId: null,
      title: `New Application: ${row.school_name} (${row.reference_code})`,
      detail: row.city || 'Pending review',
      createdAt: row.created_at,
    });
  }
  return items;
};

export const findPlatformAnalyticsOverview = async () => {
  const [
    schoolsRes,
    inquiriesRes,
    expiringRes,
    adoptionRes,
    perSchoolRes,
    ticketsRes,
    crashesRes,
    billingRes,
    mrrSubscriptionsRes,
    modeRes,
    monthlyRevRes,
    upcomingRenewalsRes,
    schoolGrowthRes,
    activitiesRes,
  ] = await Promise.all([
    pool.query(
      `SELECT
         COUNT(*)::int AS total_schools,
         COUNT(*) FILTER (WHERE sl.status = 'active')::int AS active_schools,
         COUNT(*) FILTER (WHERE sl.status = 'grace')::int AS grace_schools,
         COUNT(*) FILTER (WHERE sl.status = 'limited')::int AS limited_schools,
         COUNT(*) FILTER (WHERE sl.status = 'expired')::int AS expired_schools,
         COUNT(*) FILTER (WHERE sl.status = 'locked')::int AS locked_schools,
         COUNT(*) FILTER (WHERE sl.id IS NULL)::int AS unassigned_schools
       FROM schools s
       LEFT JOIN school_licenses sl ON sl.school_id = s.id`
    ),
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('pending', 'contacted'))::int AS pending_applications
       FROM school_inquiries`
    ),
    pool.query(
      `SELECT s.id, s.name, s.code, sl.ends_at, sl.status, p.name AS plan_name,
              COUNT(*) OVER()::int AS total_expiring
       FROM school_licenses sl
       JOIN schools s ON s.id = sl.school_id
       LEFT JOIN plans p ON p.id = sl.plan_id
       WHERE sl.status IN ('active', 'grace', 'limited')
         AND sl.ends_at BETWEEN NOW() AND NOW() + INTERVAL '30 days'
       ORDER BY sl.ends_at ASC
       LIMIT 15`
    ),
    pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM students WHERE status = 'active') AS total_students,
         (SELECT COUNT(*)::int FROM teachers WHERE status = 'active') AS total_teachers,
         (SELECT COUNT(*)::int FROM staff WHERE status = 'active') AS total_staff,
         (SELECT COUNT(*)::int FROM user_school_roles WHERE role = 'admin' AND is_active = TRUE) AS total_school_admins,
         (SELECT COUNT(*)::int FROM user_school_roles WHERE role = 'parent' AND is_active = TRUE) AS total_parents,
         (SELECT COUNT(*)::int FROM users WHERE is_active = TRUE) AS total_registered_users`
    ),
    pool.query(
      `SELECT s.id, s.name, s.code, COALESCE(sl.status, 'unassigned') AS license_status,
              (SELECT COUNT(*)::int FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS students,
              (SELECT COUNT(*)::int FROM teachers t WHERE t.school_id = s.id AND t.status = 'active') AS teachers,
              (SELECT COUNT(*)::int FROM staff sf WHERE sf.school_id = s.id AND sf.status = 'active') AS staff,
              (SELECT COUNT(DISTINCT usr.user_id)::int FROM user_school_roles usr WHERE usr.school_id = s.id AND usr.is_active = TRUE) AS total_users
       FROM schools s
       LEFT JOIN school_licenses sl ON sl.school_id = s.id
       ORDER BY total_users DESC, s.id ASC
       LIMIT 15`
    ),
    pool.query(
      `SELECT
         COUNT(*)::int AS total_tickets,
         COUNT(*) FILTER (WHERE status = 'open')::int AS open_count,
         COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress_count,
         COUNT(*) FILTER (WHERE status IN ('open', 'in_progress') AND priority = 'critical')::int AS critical_open_count,
         COUNT(*) FILTER (WHERE status IN ('resolved', 'closed'))::int AS resolved_count
       FROM support_tickets`
    ),
    pool.query(
      `SELECT
         COUNT(*)::int AS total_errors,
         COUNT(*) FILTER (WHERE status_code >= 500)::int AS server_crashes_5xx,
         COUNT(*) FILTER (WHERE status_code >= 500 AND created_at >= NOW() - INTERVAL '24 hours')::int AS crashes_24h,
         COUNT(*) FILTER (WHERE status_code >= 500 AND created_at >= NOW() - INTERVAL '7 days')::int AS crashes_7d
       FROM error_events`
    ),
    pool.query(
      `SELECT
         COALESCE(SUM(amount_paise) FILTER (WHERE payment_status = 'paid'), 0)::bigint AS total_revenue_paise,
         COALESCE(SUM(amount_paise) FILTER (WHERE payment_status = 'paid' AND paid_at >= DATE_TRUNC('month', NOW())), 0)::bigint AS month_revenue_paise,
         (SELECT COUNT(*)::int FROM school_licenses WHERE status IN ('active', 'grace', 'limited') AND next_due_at IS NOT NULL AND next_due_at < NOW()) AS overdue_due_count,
         (SELECT COUNT(*)::int FROM school_licenses WHERE status IN ('active', 'grace', 'limited') AND next_due_at IS NOT NULL AND next_due_at BETWEEN NOW() AND NOW() + INTERVAL '14 days') AS due_soon_count
       FROM school_billing_history`
    ),
    pool.query(
      `SELECT sl.school_id, lb.amount_paise, lb.billing_period_start, lb.billing_period_end,
              sl.starts_at AS license_starts_at, sl.ends_at AS license_ends_at
       FROM school_licenses sl
       JOIN LATERAL (
         SELECT amount_paise, billing_period_start, billing_period_end
         FROM school_billing_history sbh
         WHERE sbh.school_id = sl.school_id AND sbh.payment_status = 'paid'
         ORDER BY sbh.paid_at DESC, sbh.id DESC
         LIMIT 1
       ) lb ON TRUE
       WHERE sl.status IN ('active', 'grace', 'limited')
         AND sl.starts_at <= NOW()
         AND sl.ends_at >= NOW()`
    ),
    pool.query(
      `SELECT payment_mode, COUNT(*)::int AS count, COALESCE(SUM(amount_paise), 0)::bigint AS total_paise
       FROM school_billing_history
       WHERE payment_status = 'paid'
       GROUP BY payment_mode
       ORDER BY total_paise DESC`
    ),
    pool.query(
      `SELECT TO_CHAR(DATE_TRUNC('month', paid_at), 'YYYY-MM') AS month,
              COALESCE(SUM(amount_paise), 0)::bigint AS revenue_paise,
              COUNT(*)::int AS transactions
       FROM school_billing_history
       WHERE payment_status = 'paid'
         AND paid_at >= DATE_TRUNC('month', NOW()) - INTERVAL '5 months'
       GROUP BY DATE_TRUNC('month', paid_at)
       ORDER BY DATE_TRUNC('month', paid_at) ASC`
    ),
    pool.query(
      `SELECT s.id, s.name, s.code, sl.next_due_at, sl.next_due_amount_paise,
              sl.preferred_payment_mode, p.name AS plan_name
       FROM school_licenses sl
       JOIN schools s ON s.id = sl.school_id
       LEFT JOIN plans p ON p.id = sl.plan_id
       WHERE sl.status IN ('active', 'grace', 'limited')
         AND sl.next_due_at IS NOT NULL
         AND sl.next_due_at BETWEEN NOW() AND NOW() + INTERVAL '30 days'
       ORDER BY sl.next_due_at ASC
       LIMIT 12`
    ),
    pool.query(
      `SELECT TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month,
              COUNT(*)::int AS new_schools
       FROM schools
       WHERE created_at >= DATE_TRUNC('month', NOW()) - INTERVAL '5 months'
       GROUP BY DATE_TRUNC('month', created_at)
       ORDER BY DATE_TRUNC('month', created_at) ASC`
    ),
    pool.query(
      `SELECT * FROM (
         SELECT 'inquiry' AS kind, reference_code AS code, school_name AS title,
                status AS subtitle, id::text AS ref_id, created_at
         FROM school_inquiries
         UNION ALL
         SELECT 'purchase' AS kind, invoice_number AS code,
                (SELECT name FROM schools WHERE id = school_id) AS title,
                payment_mode || ' · ' || payment_status AS subtitle, school_id::text AS ref_id, paid_at AS created_at
         FROM school_billing_history
         UNION ALL
         SELECT 'ticket' AS kind, ticket_code AS code, subject AS title,
                priority || ' · ' || status AS subtitle, school_id::text AS ref_id, created_at
         FROM support_tickets
         UNION ALL
         SELECT 'support_access' AS kind, 'AUDIT-' || id::text AS code,
                (SELECT name FROM schools WHERE id = school_id) AS title,
                reason AS subtitle, school_id::text AS ref_id, created_at
         FROM support_access_logs
       ) feed
       ORDER BY created_at DESC
       LIMIT 15`
    ),
  ]);

  const sch = schoolsRes.rows[0];
  const inactiveSchools = Math.max(0, (sch?.total_schools || 0) - (sch?.active_schools || 0));
  const suspendedSchools = (sch?.locked_schools || 0) + (sch?.expired_schools || 0);
  const mrrPaise = computeNormalizedMrrPaise(mrrSubscriptionsRes.rows);

  return {
    schoolsSummary: {
      totalSchools: sch.total_schools,
      activeSchools: sch.active_schools,
      inactiveSchools,
      suspendedSchools,
      pendingApplications: inquiriesRes.rows[0]?.pending_applications || 0,
      expiringLicensesCount: expiringRes.rows[0]?.total_expiring ?? 0,
      expiringLicenses: expiringRes.rows.map(({ total_expiring: _total, ...rest }) => rest),
      byStatus: {
        active: sch.active_schools,
        grace: sch.grace_schools,
        limited: sch.limited_schools,
        expired: sch.expired_schools,
        locked: sch.locked_schools,
        unassigned: sch.unassigned_schools,
      },
    },
    adoptionSummary: {
      totalStudents: adoptionRes.rows[0].total_students,
      totalTeachers: adoptionRes.rows[0].total_teachers,
      totalStaff: adoptionRes.rows[0].total_staff,
      totalSchoolAdmins: adoptionRes.rows[0].total_school_admins,
      totalParents: adoptionRes.rows[0].total_parents,
      totalRegisteredUsers: adoptionRes.rows[0].total_registered_users,
      perSchoolAdoption: perSchoolRes.rows,
    },
    ticketsSummary: {
      totalTickets: ticketsRes.rows[0].total_tickets,
      openCount: ticketsRes.rows[0].open_count,
      inProgressCount: ticketsRes.rows[0].in_progress_count,
      criticalOpenCount: ticketsRes.rows[0].critical_open_count,
      resolvedCount: ticketsRes.rows[0].resolved_count,
    },
    crashSummary: {
      totalErrors: crashesRes.rows[0].total_errors,
      serverCrashes5xx: crashesRes.rows[0].server_crashes_5xx,
      crashes24h: crashesRes.rows[0].crashes_24h,
      crashes7d: crashesRes.rows[0].crashes_7d,
    },
    billingSummary: {
      mrrPaise,
      totalRevenuePaise: Number(billingRes.rows[0].total_revenue_paise || 0),
      monthRevenuePaise: Number(billingRes.rows[0].month_revenue_paise || 0),
      overdueDueCount: billingRes.rows[0].overdue_due_count,
      dueSoonCount: billingRes.rows[0].due_soon_count,
      byPaymentMode: modeRes.rows.map((m) => ({
        paymentMode: m.payment_mode,
        count: m.count,
        totalPaise: Number(m.total_paise || 0),
      })),
      monthlyTrend: monthlyRevRes.rows.map((r) => ({
        month: r.month,
        revenuePaise: Number(r.revenue_paise || 0),
        transactions: r.transactions,
      })),
      upcomingRenewals: upcomingRenewalsRes.rows,
    },
    schoolGrowth: schoolGrowthRes.rows,
    actionRequired: {
      pendingApplications: inquiriesRes.rows[0]?.pending_applications || 0,
      overduePayments: billingRes.rows[0].overdue_due_count,
      expiringLicenses: expiringRes.rows[0]?.total_expiring ?? 0,
      criticalTickets: ticketsRes.rows[0].critical_open_count,
      crashes24h: crashesRes.rows[0].crashes_24h,
    },
    recentActivities: activitiesRes.rows,
  };
};

export const searchPlatformEntities = async ({ q, page = 1, limit = 8 }) => {
  const safeLimit = Math.min(20, Math.max(1, Number(limit) || 8));
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;
  const pattern = `%${escapeLikePattern(q)}%`;

  const [
    schoolsRes,
    schoolsCountRes,
    inquiriesRes,
    inquiriesCountRes,
    purchasesRes,
    purchasesCountRes,
    ticketsRes,
    ticketsCountRes,
  ] = await Promise.all([
    pool.query(
      `SELECT s.id, s.name, s.code, ss.slug, ss.city, sl.status AS license_status
       FROM schools s
       LEFT JOIN school_sites ss ON ss.school_id = s.id
       LEFT JOIN school_licenses sl ON sl.school_id = s.id
       WHERE s.name ILIKE $1 ESCAPE '\\'
          OR s.code ILIKE $1 ESCAPE '\\'
          OR COALESCE(ss.city, '') ILIKE $1 ESCAPE '\\'
          OR COALESCE(ss.slug, '') ILIKE $1 ESCAPE '\\'
       ORDER BY s.name ASC
       LIMIT $2 OFFSET $3`,
      [pattern, safeLimit, offset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total
       FROM schools s
       LEFT JOIN school_sites ss ON ss.school_id = s.id
       WHERE s.name ILIKE $1 ESCAPE '\\'
          OR s.code ILIKE $1 ESCAPE '\\'
          OR COALESCE(ss.city, '') ILIKE $1 ESCAPE '\\'
          OR COALESCE(ss.slug, '') ILIKE $1 ESCAPE '\\'`,
      [pattern]
    ),
    pool.query(
      `SELECT id, reference_code, school_name, city, status
       FROM school_inquiries
       WHERE school_name ILIKE $1 ESCAPE '\\'
          OR reference_code ILIKE $1 ESCAPE '\\'
          OR contact_email ILIKE $1 ESCAPE '\\'
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [pattern, safeLimit, offset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total
       FROM school_inquiries
       WHERE school_name ILIKE $1 ESCAPE '\\'
          OR reference_code ILIKE $1 ESCAPE '\\'
          OR contact_email ILIKE $1 ESCAPE '\\'`,
      [pattern]
    ),
    pool.query(
      `SELECT sbh.id, sbh.school_id, sbh.invoice_number, sbh.amount_paise, sbh.payment_mode,
              s.name AS school_name, s.code AS school_code
       FROM school_billing_history sbh
       JOIN schools s ON s.id = sbh.school_id
       WHERE sbh.invoice_number ILIKE $1 ESCAPE '\\'
          OR COALESCE(sbh.payment_reference, '') ILIKE $1 ESCAPE '\\'
          OR s.name ILIKE $1 ESCAPE '\\'
       ORDER BY sbh.paid_at DESC
       LIMIT $2 OFFSET $3`,
      [pattern, safeLimit, offset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total
       FROM school_billing_history sbh
       JOIN schools s ON s.id = sbh.school_id
       WHERE sbh.invoice_number ILIKE $1 ESCAPE '\\'
          OR COALESCE(sbh.payment_reference, '') ILIKE $1 ESCAPE '\\'
          OR s.name ILIKE $1 ESCAPE '\\'`,
      [pattern]
    ),
    pool.query(
      `SELECT st.id, st.school_id, st.ticket_code, st.subject, st.priority, st.status,
              s.code AS school_code
       FROM support_tickets st
       JOIN schools s ON s.id = st.school_id
       WHERE st.ticket_code ILIKE $1 ESCAPE '\\'
          OR st.subject ILIKE $1 ESCAPE '\\'
          OR s.name ILIKE $1 ESCAPE '\\'
       ORDER BY st.created_at DESC
       LIMIT $2 OFFSET $3`,
      [pattern, safeLimit, offset]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total
       FROM support_tickets st
       JOIN schools s ON s.id = st.school_id
       WHERE st.ticket_code ILIKE $1 ESCAPE '\\'
          OR st.subject ILIKE $1 ESCAPE '\\'
          OR s.name ILIKE $1 ESCAPE '\\'`,
      [pattern]
    ),
  ]);

  const totals = {
    schools: schoolsCountRes.rows[0]?.total || 0,
    inquiries: inquiriesCountRes.rows[0]?.total || 0,
    purchases: purchasesCountRes.rows[0]?.total || 0,
    tickets: ticketsCountRes.rows[0]?.total || 0,
  };
  const maxCategoryTotal = Math.max(
    totals.schools,
    totals.inquiries,
    totals.purchases,
    totals.tickets
  );

  return {
    schools: schoolsRes.rows,
    inquiries: inquiriesRes.rows,
    purchases: purchasesRes.rows,
    tickets: ticketsRes.rows,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total: totals.schools + totals.inquiries + totals.purchases + totals.tickets,
      totalPages: Math.max(1, Math.ceil(maxCategoryTotal / safeLimit)),
      totals,
    },
  };
};

export const findPlatformNotifications = async () => {
  const [expiringRes, overdueRes, ticketsRes, crashesRes, inquiriesRes] = await Promise.all([
    pool.query(
      `SELECT s.id AS school_id, s.name, s.code, sl.ends_at
       FROM school_licenses sl
       JOIN schools s ON s.id = sl.school_id
       WHERE sl.status IN ('active', 'grace', 'limited')
         AND sl.ends_at BETWEEN NOW() AND NOW() + INTERVAL '14 days'
       ORDER BY sl.ends_at ASC
       LIMIT 10`
    ),
    pool.query(
      `SELECT s.id AS school_id, s.name, s.code, sl.next_due_at, sl.next_due_amount_paise
       FROM school_licenses sl
       JOIN schools s ON s.id = sl.school_id
       WHERE sl.status IN ('active', 'grace', 'limited')
         AND sl.next_due_at IS NOT NULL
         AND sl.next_due_at < NOW()
       ORDER BY sl.next_due_at ASC
       LIMIT 10`
    ),
    pool.query(
      `SELECT st.id, st.school_id, st.ticket_code, st.subject, st.priority, st.created_at,
              s.code AS school_code
       FROM support_tickets st
       JOIN schools s ON s.id = st.school_id
       WHERE st.status IN ('open', 'in_progress')
       ORDER BY CASE st.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 ELSE 2 END, st.created_at DESC
       LIMIT 10`
    ),
    pool.query(
      `SELECT MIN(ee.id) AS id,
              ee.school_id,
              ee.route,
              ee.method,
              ee.status_code,
              COUNT(*)::int AS occurrences,
              MAX(ee.message) AS message,
              MAX(ee.created_at) AS created_at,
              MAX(s.code) AS school_code
       FROM error_events ee
       LEFT JOIN schools s ON s.id = ee.school_id
       WHERE ee.status_code >= 500 AND ee.created_at >= NOW() - INTERVAL '24 hours'
       GROUP BY ee.school_id, ee.route, ee.method, ee.status_code
       ORDER BY MAX(ee.created_at) DESC
       LIMIT 10`
    ),
    pool.query(
      `SELECT id, reference_code, school_name, city, created_at
       FROM school_inquiries
       WHERE status = 'pending'
       ORDER BY created_at DESC
       LIMIT 10`
    ),
  ]);

  return buildPlatformNotificationItems({
    tickets: ticketsRes.rows,
    crashes: crashesRes.rows,
    overdue: overdueRes.rows,
    expiring: expiringRes.rows,
    inquiries: inquiriesRes.rows,
  });
};
