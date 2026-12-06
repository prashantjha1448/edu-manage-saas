import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';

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
  reviewerUserId,
}) => {
  const { rows } = await pool.query(
    `UPDATE school_inquiries
     SET status = $2,
         review_notes = COALESCE($3, review_notes),
         reviewed_by = $4,
         reviewed_at = NOW(),
         updated_at = NOW()
     WHERE id = $1 AND status <> 'provisioned'
     RETURNING *`,
    [inquiryId, status, reviewNotes, reviewerUserId]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Inquiry not found or already provisioned');
  }
  return rows[0];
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
  reviewNotes = null,
  reviewerUserId,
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

    // 1. Create the isolated School tenant
    const schoolRes = await client.query(
      `INSERT INTO schools (name, code, email, phone)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, code, email, phone, created_at`,
      [inq.school_name, schoolCode, adminEmail, adminPhone]
    );
    const school = schoolRes.rows[0];

    // 2. Create its customizable white-label site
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

    // 3. Create or link the School Admin account cleanly without overriding other schools
    let adminUserId;
    const existingUser = await client.query(
      `SELECT id, name, email, phone FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [adminEmail]
    );
    if (existingUser.rows[0]) {
      adminUserId = existingUser.rows[0].id;
    } else {
      const userInsert = await client.query(
        `INSERT INTO users (name, email, phone, password_hash, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING id`,
        [adminName, adminEmail, adminPhone, passwordHash]
      );
      adminUserId = userInsert.rows[0].id;
    }

    await client.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
       VALUES ($1, $2, 'admin', TRUE)
       ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
      [adminUserId, school.id]
    );

    // 4. Default current Academic Year for the new school
    await client.query(
      `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
       VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE)
       ON CONFLICT (school_id, name) DO NOTHING`,
      [school.id]
    );

    // 5. Mark inquiry provisioned
    const updatedInq = await client.query(
      `UPDATE school_inquiries
       SET status = 'provisioned',
           provisioned_school_id = $2,
           review_notes = COALESCE($3, review_notes),
           reviewed_by = $4,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [inquiryId, school.id, reviewNotes, reviewerUserId]
    );

    await recordAuditLog(
      {
        schoolId: school.id,
        actorUserId: reviewerUserId,
        entityType: 'school',
        entityId: school.id,
        action: 'platform.school_provisioned',
        metadata: { inquiryId, schoolCode, slug, adminEmail },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return {
      inquiry: updatedInq.rows[0],
      school,
      site: siteRes.rows[0],
      admin: { userId: adminUserId, name: adminName, email: adminEmail, phone: adminPhone },
    };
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
            ss.slug, ss.custom_domain, ss.board, ss.city, ss.state, ss.primary_color,
            (SELECT COUNT(*)::int FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS active_students,
            (SELECT COUNT(*)::int FROM teachers t WHERE t.school_id = s.id AND t.status = 'active') AS active_teachers
     FROM schools s
     LEFT JOIN school_sites ss ON ss.school_id = s.id
     ORDER BY s.created_at DESC`
  );
  return rows;
};
