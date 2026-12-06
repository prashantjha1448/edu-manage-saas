import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';

export const findPlatformAdminByEmail = async (email, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, name, email, password_hash, totp_secret, totp_enabled, is_active, last_login_at
     FROM platform_admins
     WHERE LOWER(email) = $1
     LIMIT 1`,
    [email.toLowerCase()]
  );
  return rows[0] || null;
};

export const findPlatformAdminById = async (id, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, name, email, totp_secret, totp_enabled, is_active, last_login_at, created_at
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
    `SELECT id, code, name, description, default_max_students, default_max_storage_mb, features
     FROM plans
     WHERE is_active = TRUE
     ORDER BY id ASC`
  );
  return rows;
};

export const findPlanByCode = async (code, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, code, name, default_max_students, default_max_storage_mb, features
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

export const findSchoolInquiries = async ({ status = null } = {}) => {
  const params = [];
  const where = status ? ((params.push(status), `WHERE si.status = $1`)) : '';
  const { rows } = await pool.query(
    `SELECT si.*, s.code AS provisioned_school_code, ss.slug AS provisioned_slug
     FROM school_inquiries si
     LEFT JOIN schools s ON s.id = si.provisioned_school_id
     LEFT JOIN school_sites ss ON ss.school_id = si.provisioned_school_id
     ${where}
     ORDER BY si.created_at DESC
     LIMIT 100`,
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

const upsertSchoolAdminUserTx = async (client, { schoolId, name, email, phone, passwordHash }) => {
  let userId;
  if (email) {
    const byEmail = await client.query(
      `SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [email.toLowerCase()]
    );
    if (byEmail.rows[0]) userId = byEmail.rows[0].id;
  }
  if (!userId && phone) {
    const byPhone = await client.query(`SELECT id FROM users WHERE phone = $1 LIMIT 1`, [phone]);
    if (byPhone.rows[0]) userId = byPhone.rows[0].id;
  }
  if (!userId) {
    const inserted = await client.query(
      `INSERT INTO users (name, email, phone, password_hash, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id`,
      [name, email ? email.toLowerCase() : null, phone || null, passwordHash]
    );
    userId = inserted.rows[0].id;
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
  passwordHash,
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
      passwordHash,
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
  passwordHash,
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
      passwordHash,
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
    return { school, site: siteRes.rows[0], admin, license: licRes.rows[0] };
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
  passwordHash,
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

    const admin = await upsertSchoolAdminUserTx(client, {
      schoolId,
      name,
      email,
      phone,
      passwordHash,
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
  maxStorageMb,
  featureFlags,
  statusReason = null,
  platformAdminId,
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

    const { rows } = await client.query(
      `INSERT INTO school_licenses (
         school_id, plan_id, starts_at, ends_at, grace_ends_at, status,
         max_students, max_storage_mb, feature_flags, status_reason, updated_by, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, NOW())
       ON CONFLICT (school_id) DO UPDATE SET
         plan_id = EXCLUDED.plan_id,
         starts_at = EXCLUDED.starts_at,
         ends_at = EXCLUDED.ends_at,
         grace_ends_at = EXCLUDED.grace_ends_at,
         status = EXCLUDED.status,
         max_students = EXCLUDED.max_students,
         max_storage_mb = EXCLUDED.max_storage_mb,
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
        maxStorageMb ?? plan.default_max_storage_mb,
        JSON.stringify(featureFlags ?? plan.features ?? {}),
        statusReason,
        platformAdminId,
      ]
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
}) => {
  const { rows } = await pool.query(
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
  if (!rows[0]) {
    throw new ApiError(404, 'License not found for this school');
  }
  return rows[0];
};

export const findAllOnboardedSchoolsForOwner = async () => {
  const { rows } = await pool.query(
    `SELECT s.id, s.name, s.code, s.email, s.phone, s.created_at,
            ss.slug, ss.custom_domain, ss.board, ss.city, ss.state,
            sl.status AS license_status, sl.starts_at AS license_starts_at,
            sl.ends_at AS license_ends_at, sl.grace_ends_at,
            sl.max_students, sl.max_storage_mb, sl.feature_flags,
            p.code AS plan_code, p.name AS plan_name,
            (SELECT COUNT(*)::int FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS active_students,
            (SELECT COUNT(*)::int FROM teachers t WHERE t.school_id = s.id AND t.status = 'active') AS active_teachers
     FROM schools s
     LEFT JOIN school_sites ss ON ss.school_id = s.id
     LEFT JOIN school_licenses sl ON sl.school_id = s.id
     LEFT JOIN plans p ON p.id = sl.plan_id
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
