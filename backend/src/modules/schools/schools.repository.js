import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { ensureSchoolRbacSeeded } from '../../middlewares/rbac.middleware.js';
import { ensureAdmissionDefaultsTx } from '../schoolAdmin/admissions.service.js';
import { recordAuditLog } from '../audit/audit.repository.js';

export const registerSchoolWithAdminTx = async ({
  schoolName,
  schoolCode,
  schoolEmail = null,
  schoolPhone = null,
  adminName,
  adminEmail = null,
  adminPhone = null,
  passwordHash,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (adminEmail) {
      const emailCheck = await client.query(
        `SELECT id FROM users WHERE LOWER(email) = $1`,
        [adminEmail]
      );
      if (emailCheck.rows[0]) {
        throw new ApiError(409, 'Admin email is already registered');
      }
    }
    if (adminPhone) {
      const phoneCheck = await client.query(
        `SELECT id FROM users WHERE phone = $1`,
        [adminPhone]
      );
      if (phoneCheck.rows[0]) {
        throw new ApiError(409, 'Admin phone is already registered');
      }
    }

    const schoolRes = await client.query(
      `INSERT INTO schools (name, code, email, phone)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, code, email, phone, created_at`,
      [schoolName, schoolCode, schoolEmail, schoolPhone]
    );
    const school = schoolRes.rows[0];

    const defaultSlug = school.code.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    await client.query(
      `INSERT INTO school_sites (school_id, slug, tagline, hero_heading, hero_subheading, about_heading, about_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (school_id) DO NOTHING`,
      [
        school.id,
        defaultSlug,
        `Empowering Students at ${school.name}`,
        `Welcome to ${school.name}`,
        'Unified academics, attendance, fees, transport, and parent-teacher communication.',
        `About ${school.name}`,
        `${school.name} runs an independent, privacy-first digital campus portal for students, parents, teachers, guards, and drivers.`,
      ]
    );

    const userRes = await client.query(
      `INSERT INTO users (name, email, phone, password_hash, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id, name, email, phone, is_active`,
      [adminName, adminEmail, adminPhone, passwordHash]
    );
    const adminUser = userRes.rows[0];

    await client.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
       VALUES ($1, $2, 'admin', TRUE)`,
      [adminUser.id, school.id]
    );

    await ensureSchoolRbacSeeded(school.id, client);
    await ensureAdmissionDefaultsTx(school.id, client);

    await recordAuditLog(
      {
        schoolId: school.id,
        actorUserId: adminUser.id,
        entityType: 'school',
        entityId: school.id,
        action: 'school.registered',
        metadata: { schoolCode: school.code },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return { school, adminUser };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const createAcademicYearTx = async ({
  schoolId,
  name,
  startDate,
  endDate,
  isCurrent = false,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (isCurrent) {
      await client.query(
        `UPDATE academic_years
         SET is_current = FALSE
         WHERE school_id = $1 AND is_current = TRUE`,
        [schoolId]
      );
    }

    const { rows } = await client.query(
      `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, school_id, name, start_date, end_date, is_current, created_at`,
      [schoolId, name, startDate, endDate, isCurrent]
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

export const setCurrentAcademicYearTx = async ({ schoolId, yearId }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existsRes = await client.query(
      `SELECT id FROM academic_years WHERE id = $1 AND school_id = $2`,
      [yearId, schoolId]
    );
    if (!existsRes.rows[0]) {
      throw new ApiError(404, 'Academic year not found in this school');
    }

    await client.query(
      `UPDATE academic_years
       SET is_current = FALSE
       WHERE school_id = $1 AND is_current = TRUE`,
      [schoolId]
    );

    const { rows } = await client.query(
      `UPDATE academic_years
       SET is_current = TRUE
       WHERE id = $1 AND school_id = $2
       RETURNING id, school_id, name, start_date, end_date, is_current`,
      [yearId, schoolId]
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

export const findAcademicYearsBySchool = async (schoolId) => {
  const { rows } = await pool.query(
    `SELECT id, school_id, name, start_date, end_date, is_current, created_at
     FROM academic_years
     WHERE school_id = $1
     ORDER BY start_date DESC`,
    [schoolId]
  );
  return rows;
};

export const createClass = async ({
  schoolId,
  name,
  displayOrder,
  allowStudentLogin,
  isActive = true,
  academicYearId = null,
  actorUserId = null,
}) => {
  if (academicYearId) {
    const ayRes = await pool.query(
      `SELECT id FROM academic_years WHERE id = $1 AND school_id = $2`,
      [academicYearId, schoolId]
    );
    if (!ayRes.rows[0]) {
      throw new ApiError(404, 'Academic year not found in this school');
    }
  }
  const { rows } = await pool.query(
    `INSERT INTO classes (
       school_id, name, display_order, allow_student_login, is_active, academic_year_id, created_by, updated_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
     RETURNING id, school_id, academic_year_id, name, display_order, allow_student_login, is_active, created_at, updated_at`,
    [schoolId, name, displayOrder, allowStudentLogin, isActive, academicYearId, actorUserId]
  );
  return rows[0];
};

export const findClassesBySchool = async (
  schoolId,
  { activeOnly = true, academicYearId = null } = {}
) => {
  const params = [schoolId];
  const conditions = ['school_id = $1'];
  if (activeOnly) {
    conditions.push('is_active = TRUE');
  }
  if (academicYearId) {
    params.push(academicYearId);
    conditions.push(`(academic_year_id = $${params.length} OR academic_year_id IS NULL)`);
  }
  const { rows } = await pool.query(
    `SELECT id, school_id, academic_year_id, name, display_order, allow_student_login, is_active, created_at, updated_at
     FROM classes
     WHERE ${conditions.join(' AND ')}
     ORDER BY display_order ASC, name ASC, id ASC`,
    params
  );
  return rows;
};

export const updateClassById = async ({
  schoolId,
  classId,
  name,
  displayOrder,
  allowStudentLogin,
  isActive,
  academicYearId,
  hasAcademicYearId = false,
  actorUserId = null,
}) => {
  if (hasAcademicYearId && academicYearId) {
    const ayRes = await pool.query(
      `SELECT id FROM academic_years WHERE id = $1 AND school_id = $2`,
      [academicYearId, schoolId]
    );
    if (!ayRes.rows[0]) {
      throw new ApiError(404, 'Academic year not found in this school');
    }
  }
  const { rows } = await pool.query(
    `UPDATE classes
     SET name = COALESCE($3, name),
         display_order = COALESCE($4, display_order),
         allow_student_login = COALESCE($5, allow_student_login),
         is_active = COALESCE($6, is_active),
         academic_year_id = CASE WHEN $7::boolean THEN $8 ELSE academic_year_id END,
         updated_by = COALESCE($9, updated_by),
         updated_at = NOW()
     WHERE id = $1 AND school_id = $2
     RETURNING id, school_id, academic_year_id, name, display_order, allow_student_login, is_active, created_at, updated_at`,
    [
      classId,
      schoolId,
      name ?? null,
      displayOrder ?? null,
      allowStudentLogin ?? null,
      isActive ?? null,
      Boolean(hasAcademicYearId),
      academicYearId ?? null,
      actorUserId,
    ]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Class not found in this school');
  }
  return rows[0];
};

export const createSection = async ({
  schoolId,
  classId,
  name,
  capacity = null,
  displayOrder,
  isActive = true,
  actorUserId = null,
}) => {
  const classRes = await pool.query(
    `SELECT id FROM classes WHERE id = $1 AND school_id = $2`,
    [classId, schoolId]
  );
  if (!classRes.rows[0]) {
    throw new ApiError(404, 'Class not found in this school');
  }

  let resolvedOrder = displayOrder;
  if (resolvedOrder === undefined || resolvedOrder === null) {
    const maxRes = await pool.query(
      `SELECT COALESCE(MAX(display_order), 0)::int + 1 AS next_order FROM sections WHERE school_id = $1 AND class_id = $2`,
      [schoolId, classId]
    );
    resolvedOrder = maxRes.rows[0].next_order;
  }

  const { rows } = await pool.query(
    `INSERT INTO sections (
       school_id, class_id, name, capacity, display_order, is_active, created_by, updated_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
     RETURNING id, school_id, class_id, name, capacity, display_order, is_active, class_teacher_id, created_at, updated_at`,
    [schoolId, classId, name, capacity, resolvedOrder, isActive, actorUserId]
  );
  return rows[0];
};

export const findSectionsByClass = async ({ schoolId, classId, activeOnly = true }) => {
  const conditions = ['school_id = $1', 'class_id = $2'];
  if (activeOnly) {
    conditions.push('is_active = TRUE');
  }
  const { rows } = await pool.query(
    `SELECT id, school_id, class_id, name, capacity, display_order, is_active, class_teacher_id, created_at, updated_at
     FROM sections
     WHERE ${conditions.join(' AND ')}
     ORDER BY display_order ASC, name ASC, id ASC`,
    [schoolId, classId]
  );
  return rows;
};

export const createSubject = async ({ schoolId, name, code = null }) => {
  const { rows } = await pool.query(
    `INSERT INTO subjects (school_id, name, code)
     VALUES ($1, $2, $3)
     RETURNING id, school_id, name, code, created_at`,
    [schoolId, name, code]
  );
  return rows[0];
};

export const findSubjectsBySchool = async (schoolId) => {
  const { rows } = await pool.query(
    `SELECT id, school_id, name, code, created_at
     FROM subjects
     WHERE school_id = $1
     ORDER BY name ASC`,
    [schoolId]
  );
  return rows;
};

const SCHOOL_SITE_SELECT = `
  SELECT s.id, s.name, s.code, s.email, s.phone, s.created_at,
         COALESCE(ss.slug, LOWER(s.code)) AS slug,
         ss.custom_domain,
         COALESCE(ss.tagline, 'Excellence in Education') AS tagline,
         COALESCE(ss.board, 'CBSE') AS board,
         COALESCE(ss.city, 'India') AS city,
         COALESCE(ss.state, 'India') AS state,
         ss.address,
         ss.logo_url,
         COALESCE(ss.primary_color, '#1d4ed8') AS primary_color,
         COALESCE(ss.accent_color, '#0f172a') AS accent_color,
         COALESCE(ss.hero_heading, 'Welcome to ' || s.name) AS hero_heading,
         COALESCE(ss.hero_subheading, 'Independent school portal for academics, attendance, fees & transport.') AS hero_subheading,
         ss.hero_image_url,
         ss.promo_video_url,
         COALESCE(ss.about_heading, 'About ' || s.name) AS about_heading,
         ss.about_text,
         ss.principal_message,
         COALESCE(ss.highlights, '[]'::jsonb) AS highlights,
         COALESCE(ss.gallery_urls, '[]'::jsonb) AS gallery_urls
  FROM schools s
  LEFT JOIN school_sites ss ON ss.school_id = s.id
`;

export const resolvePublicSchoolSite = async ({ domain = null, slug = null, code = null }) => {
  const clauses = [];
  const params = [];

  if (domain) {
    params.push(domain.trim().toLowerCase());
    clauses.push(`LOWER(ss.custom_domain) = $${params.length}`);
  }
  if (slug) {
    params.push(slug.trim().toLowerCase());
    clauses.push(`(LOWER(ss.slug) = $${params.length} OR LOWER(s.code) = $${params.length})`);
  }
  if (code) {
    params.push(code.trim().toUpperCase());
    clauses.push(`UPPER(s.code) = $${params.length}`);
  }

  if (clauses.length === 0) {
    return null;
  }

  const { rows } = await pool.query(
    `${SCHOOL_SITE_SELECT}
     WHERE ${clauses.join(' OR ')}
     LIMIT 1`,
    params
  );
  return rows[0] || null;
};

export const upsertSchoolBrandingTx = async ({ schoolId, actorUserId, ipAddress, ...fields }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const schoolRes = await client.query(
      `SELECT id, name, code FROM schools WHERE id = $1`,
      [schoolId]
    );
    const school = schoolRes.rows[0];
    if (!school) {
      throw new ApiError(404, 'School not found');
    }

    const fallbackSlug = school.code.toLowerCase().replace(/[^a-z0-9-]+/g, '-');

    const { rows } = await client.query(
      `INSERT INTO school_sites (
         school_id, slug, custom_domain, tagline, board, city, address,
         logo_url, primary_color, accent_color, hero_heading, hero_subheading,
         hero_image_url, promo_video_url, about_heading, about_text,
         principal_message, highlights, gallery_urls, updated_at
       )
       VALUES (
         $1, COALESCE($2, $3), $4, $5, COALESCE($6, 'CBSE'), COALESCE($7, 'Katihar'), $8,
         $9, COALESCE($10, '#1d4ed8'), COALESCE($11, '#0f172a'), $12, $13,
         $14, $15, $16, $17, $18, COALESCE($19::jsonb, '[]'::jsonb), COALESCE($20::jsonb, '[]'::jsonb), NOW()
       )
       ON CONFLICT (school_id) DO UPDATE SET
         slug = COALESCE($2, school_sites.slug),
         custom_domain = CASE WHEN $21 THEN $4 ELSE school_sites.custom_domain END,
         tagline = CASE WHEN $22 THEN $5 ELSE school_sites.tagline END,
         board = COALESCE($6, school_sites.board),
         city = COALESCE($7, school_sites.city),
         address = CASE WHEN $23 THEN $8 ELSE school_sites.address END,
         logo_url = CASE WHEN $24 THEN $9 ELSE school_sites.logo_url END,
         primary_color = COALESCE($10, school_sites.primary_color),
         accent_color = COALESCE($11, school_sites.accent_color),
         hero_heading = CASE WHEN $25 THEN $12 ELSE school_sites.hero_heading END,
         hero_subheading = CASE WHEN $26 THEN $13 ELSE school_sites.hero_subheading END,
         hero_image_url = CASE WHEN $27 THEN $14 ELSE school_sites.hero_image_url END,
         promo_video_url = CASE WHEN $28 THEN $15 ELSE school_sites.promo_video_url END,
         about_heading = CASE WHEN $29 THEN $16 ELSE school_sites.about_heading END,
         about_text = CASE WHEN $30 THEN $17 ELSE school_sites.about_text END,
         principal_message = CASE WHEN $31 THEN $18 ELSE school_sites.principal_message END,
         highlights = COALESCE($19::jsonb, school_sites.highlights),
         gallery_urls = COALESCE($20::jsonb, school_sites.gallery_urls),
         updated_at = NOW()
       RETURNING *`,
      [
        schoolId,
        fields.slug ?? null,
        fallbackSlug,
        fields.customDomain ?? null,
        fields.tagline ?? null,
        fields.board ?? null,
        fields.city ?? null,
        fields.address ?? null,
        fields.logoUrl ?? null,
        fields.primaryColor ?? null,
        fields.accentColor ?? null,
        fields.heroHeading ?? null,
        fields.heroSubheading ?? null,
        fields.heroImageUrl ?? null,
        fields.promoVideoUrl ?? null,
        fields.aboutHeading ?? null,
        fields.aboutText ?? null,
        fields.principalMessage ?? null,
        fields.highlights !== undefined ? JSON.stringify(fields.highlights) : null,
        fields.galleryUrls !== undefined ? JSON.stringify(fields.galleryUrls) : null,
        fields.customDomain !== undefined,
        fields.tagline !== undefined,
        fields.address !== undefined,
        fields.logoUrl !== undefined,
        fields.heroHeading !== undefined,
        fields.heroSubheading !== undefined,
        fields.heroImageUrl !== undefined,
        fields.promoVideoUrl !== undefined,
        fields.aboutHeading !== undefined,
        fields.aboutText !== undefined,
        fields.principalMessage !== undefined,
      ]
    );

    await recordAuditLog(
      {
        schoolId,
        actorUserId,
        entityType: 'school_site',
        entityId: schoolId,
        action: 'school.branding_updated',
        metadata: { slug: rows[0].slug, customDomain: rows[0].custom_domain },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return resolvePublicSchoolSite({ code: school.code });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};
