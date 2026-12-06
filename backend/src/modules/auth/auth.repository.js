import { pool } from '../../config/db.js';

const USER_AUTH_COLUMNS =
  'id, name, email, phone, password_hash, is_active, totp_secret, totp_enabled, must_setup_2fa, onboarding_status';

export const findUserByEmail = async (email, db = pool) => {
  const { rows } = await db.query(
    `SELECT ${USER_AUTH_COLUMNS} FROM users WHERE LOWER(email) = $1`,
    [email]
  );
  return rows[0] || null;
};

export const findUserByPhone = async (phone, db = pool) => {
  const { rows } = await db.query(
    `SELECT ${USER_AUTH_COLUMNS} FROM users WHERE phone = $1`,
    [phone]
  );
  return rows[0] || null;
};

export const findUserById = async (userId, db = pool) => {
  const { rows } = await db.query(
    'SELECT id, name, email, phone, is_active, totp_secret, totp_enabled, must_setup_2fa, onboarding_status FROM users WHERE id = $1',
    [userId]
  );
  return rows[0] || null;
};

export const saveUserTotpEnrollment = async (
  { userId, totpSecret, activate = false },
  db = pool
) => {
  await db.query(
    `UPDATE users
     SET totp_secret = COALESCE($2, totp_secret),
         totp_enabled = CASE WHEN $3 THEN TRUE ELSE totp_enabled END,
         must_setup_2fa = CASE WHEN $3 THEN FALSE ELSE must_setup_2fa END,
         onboarding_status = CASE WHEN $3 THEN 'active' ELSE onboarding_status END,
         activated_at = CASE WHEN $3 THEN COALESCE(activated_at, NOW()) ELSE activated_at END
     WHERE id = $1`,
    [userId, totpSecret || null, Boolean(activate)]
  );
};

export const findUserSchoolRoles = async (userId, db = pool) => {
  const { rows } = await db.query(
    `SELECT usr.school_id, s.name AS school_name, s.code AS school_code, usr.role
     FROM user_school_roles usr
     JOIN schools s ON s.id = usr.school_id
     WHERE usr.user_id = $1 AND usr.is_active = TRUE
     ORDER BY usr.school_id, usr.role`,
    [userId]
  );
  return rows;
};

export const findUserRolesInSchool = async (userId, schoolId, db = pool) => {
  const { rows } = await db.query(
    `SELECT role
     FROM user_school_roles
     WHERE user_id = $1 AND school_id = $2 AND is_active = TRUE`,
    [userId, schoolId]
  );
  return rows.map((r) => r.role);
};

// Feature 2: Lookup by Employee ID (teachers/staff) or Scholar ID (students)
export const findUsersByCode = async (code, schoolCode = null, db = pool) => {
  const params = [code];
  const schoolFilter = schoolCode ? 'AND UPPER(s.code) = $2' : '';
  if (schoolCode) params.push(schoolCode.trim().toUpperCase());

  const { rows } = await db.query(
    `SELECT u.id, u.name, u.email, u.phone, u.password_hash, u.is_active,
            s.id AS school_id, s.code AS school_code, s.name AS school_name,
            matched.source_role
     FROM (
       SELECT user_id, school_id, 'teacher' AS source_role
       FROM teachers
       WHERE employee_code = $1 AND status = 'active'
       UNION ALL
       SELECT user_id, school_id, staff_type AS source_role
       FROM staff
       WHERE employee_code = $1 AND user_id IS NOT NULL AND status = 'active'
       UNION ALL
       SELECT user_id, school_id, 'student' AS source_role
       FROM students
       WHERE scholar_number = $1 AND user_id IS NOT NULL AND status = 'active'
     ) matched
     JOIN users u ON u.id = matched.user_id
     JOIN schools s ON s.id = matched.school_id
     WHERE 1 = 1 ${schoolFilter}`,
    params
  );
  return rows;
};

export const saveRefreshToken = async (
  { userId, tokenHash, expiresAt, userAgent, ipAddress },
  db = pool
) => {
  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tokenHash, expiresAt, userAgent || null, ipAddress || null]
  );
};

export const findRefreshTokenByHash = async (tokenHash, db = pool) => {
  const { rows } = await db.query(
    `SELECT id, user_id, token_hash, expires_at, revoked_at, replaced_by_token_hash
     FROM refresh_tokens
     WHERE token_hash = $1`,
    [tokenHash]
  );
  return rows[0] || null;
};

export const revokeRefreshToken = async (
  tokenHash,
  replacedByHash = null,
  db = pool
) => {
  await db.query(
    `UPDATE refresh_tokens
     SET revoked_at = NOW(), replaced_by_token_hash = $2
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash, replacedByHash]
  );
};

export const revokeAllUserRefreshTokens = async (userId, db = pool) => {
  await db.query(
    `UPDATE refresh_tokens
     SET revoked_at = NOW()
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId]
  );
};

export const findUserContexts = async (userId, db = pool) => {
  const queries = [
    [
      `SELECT t.id AS context_id, t.school_id, s.code AS school_code, s.name AS school_name,
              ss.logo_url AS school_logo_url,
              t.employee_code, t.qualification, t.specialization
       FROM teachers t
       JOIN schools s ON s.id = t.school_id
       LEFT JOIN school_sites ss ON ss.school_id = s.id
       JOIN user_school_roles usr
         ON usr.user_id = t.user_id AND usr.school_id = t.school_id AND usr.role = 'teacher'
       WHERE t.user_id = $1 AND t.status = 'active' AND usr.is_active = TRUE
       ORDER BY t.school_id, t.id`,
      [userId],
    ],
    [
      `SELECT st.id AS context_id, st.school_id, s.code AS school_code, s.name AS school_name,
              ss.logo_url AS school_logo_url,
              st.scholar_number, st.full_name,
              enr.academic_year_id, enr.class_id, enr.section_id,
              enr.class_name, enr.section_name, enr.roll_number
       FROM students st
       JOIN schools s ON s.id = st.school_id
       LEFT JOIN school_sites ss ON ss.school_id = s.id
       JOIN user_school_roles usr
         ON usr.user_id = st.user_id AND usr.school_id = st.school_id AND usr.role = 'student'
       LEFT JOIN LATERAL (
         SELECT en.academic_year_id, en.class_id, en.section_id,
                c.name AS class_name, sec.name AS section_name, en.roll_number
         FROM enrollments en
         LEFT JOIN academic_years ay ON ay.id = en.academic_year_id
         LEFT JOIN classes c ON c.id = en.class_id
         LEFT JOIN sections sec ON sec.id = en.section_id
         WHERE en.student_id = st.id AND en.status = 'active'
         ORDER BY COALESCE(ay.is_current, FALSE) DESC, en.id DESC
         LIMIT 1
       ) enr ON TRUE
       WHERE st.user_id = $1 AND st.status = 'active' AND usr.is_active = TRUE
       ORDER BY st.school_id, st.id`,
      [userId],
    ],
    [
      `SELECT sf.id AS context_id, sf.school_id, s.code AS school_code, s.name AS school_name,
              ss.logo_url AS school_logo_url,
              sf.staff_type, sf.employee_code, sf.full_name
       FROM staff sf
       JOIN schools s ON s.id = sf.school_id
       LEFT JOIN school_sites ss ON ss.school_id = s.id
       JOIN user_school_roles usr
         ON usr.user_id = sf.user_id AND usr.school_id = sf.school_id AND usr.role = sf.staff_type
       WHERE sf.user_id = $1
         AND sf.staff_type IN ('guard', 'driver')
         AND sf.status = 'active'
         AND usr.is_active = TRUE
       ORDER BY sf.school_id, sf.staff_type, sf.id`,
      [userId],
    ],
    ['SELECT id FROM parents WHERE user_id = $1 LIMIT 1', [userId]],
    [
      `SELECT p.id AS parent_id, st.id AS context_id, st.id AS student_id,
              st.school_id, s.code AS school_code, s.name AS school_name,
              ss.logo_url AS school_logo_url,
              st.scholar_number, st.full_name, psr.relationship,
              psr.is_primary_contact, psr.can_pickup,
              enr.academic_year_id, enr.class_id, enr.section_id,
              enr.class_name, enr.section_name, enr.roll_number
       FROM parents p
       JOIN parent_student_relationships psr ON psr.parent_id = p.id
       JOIN students st ON st.id = psr.student_id
       JOIN schools s ON s.id = st.school_id
       LEFT JOIN school_sites ss ON ss.school_id = s.id
       JOIN user_school_roles usr
         ON usr.user_id = p.user_id AND usr.school_id = st.school_id AND usr.role = 'parent'
       LEFT JOIN LATERAL (
         SELECT en.academic_year_id, en.class_id, en.section_id,
                c.name AS class_name, sec.name AS section_name, en.roll_number
         FROM enrollments en
         LEFT JOIN academic_years ay ON ay.id = en.academic_year_id
         LEFT JOIN classes c ON c.id = en.class_id
         LEFT JOIN sections sec ON sec.id = en.section_id
         WHERE en.student_id = st.id AND en.status = 'active'
         ORDER BY COALESCE(ay.is_current, FALSE) DESC, en.id DESC
         LIMIT 1
       ) enr ON TRUE
       WHERE p.user_id = $1 AND st.status = 'active' AND usr.is_active = TRUE
       ORDER BY st.school_id, st.id`,
      [userId],
    ],
  ];

  // Run concurrently on pool, sequentially on a single transaction Client
  const results =
    db === pool
      ? await Promise.all(queries.map(([sql, params]) => db.query(sql, params)))
      : await queries.reduce(
          async (accPromise, [sql, params]) => {
            const acc = await accPromise;
            acc.push(await db.query(sql, params));
            return acc;
          },
          Promise.resolve([])
        );

  const [teacherRes, studentRes, staffRes, parentRowRes, parentChildrenRes] = results;

  return {
    teachers: teacherRes.rows,
    students: studentRes.rows,
    staff: staffRes.rows,
    parentId: parentRowRes.rows[0]?.id ?? null,
    parentChildren: parentChildrenRes.rows,
  };
};

export const verifyUserContextOwnership = async (
  { userId, contextType, contextId },
  db = pool
) => {
  if (contextType === 'teacher') {
    const { rows } = await db.query(
      `SELECT t.id, t.school_id, t.employee_code
       FROM teachers t
       JOIN user_school_roles usr
         ON usr.user_id = t.user_id AND usr.school_id = t.school_id AND usr.role = 'teacher'
       WHERE t.id = $1 AND t.user_id = $2 AND t.status = 'active' AND usr.is_active = TRUE
       LIMIT 1`,
      [contextId, userId]
    );
    if (!rows[0]) return null;
    return {
      type: 'teacher',
      id: Number(rows[0].id),
      schoolId: Number(rows[0].school_id),
      employeeCode: rows[0].employee_code,
    };
  }

  if (contextType === 'student') {
    const { rows } = await db.query(
      `SELECT st.id, st.school_id, st.scholar_number
       FROM students st
       JOIN user_school_roles usr
         ON usr.user_id = st.user_id AND usr.school_id = st.school_id AND usr.role = 'student'
       WHERE st.id = $1 AND st.user_id = $2 AND st.status = 'active' AND usr.is_active = TRUE
       LIMIT 1`,
      [contextId, userId]
    );
    if (!rows[0]) return null;
    return {
      type: 'student',
      id: Number(rows[0].id),
      schoolId: Number(rows[0].school_id),
      studentId: Number(rows[0].id),
      scholarNumber: rows[0].scholar_number,
    };
  }

  if (contextType === 'guard' || contextType === 'driver') {
    const { rows } = await db.query(
      `SELECT sf.id, sf.school_id, sf.staff_type, sf.employee_code
       FROM staff sf
       JOIN user_school_roles usr
         ON usr.user_id = sf.user_id AND usr.school_id = sf.school_id AND usr.role = sf.staff_type
       WHERE sf.id = $1 AND sf.user_id = $2 AND sf.staff_type = $3
         AND sf.status = 'active' AND usr.is_active = TRUE
       LIMIT 1`,
      [contextId, userId, contextType]
    );
    if (!rows[0]) return null;
    return {
      type: rows[0].staff_type,
      id: Number(rows[0].id),
      schoolId: Number(rows[0].school_id),
      employeeCode: rows[0].employee_code,
    };
  }

  if (contextType === 'parent') {
    const { rows } = await db.query(
      `SELECT p.id AS parent_id, st.id AS student_id, st.school_id, psr.relationship
       FROM parents p
       JOIN parent_student_relationships psr ON psr.parent_id = p.id
       JOIN students st ON st.id = psr.student_id
       JOIN user_school_roles usr
         ON usr.user_id = p.user_id AND usr.school_id = st.school_id AND usr.role = 'parent'
       WHERE st.id = $1 AND p.user_id = $2 AND st.status = 'active' AND usr.is_active = TRUE
       LIMIT 1`,
      [contextId, userId]
    );
    if (!rows[0]) return null;
    return {
      type: 'parent',
      id: Number(rows[0].student_id),
      schoolId: Number(rows[0].school_id),
      parentId: Number(rows[0].parent_id),
      studentId: Number(rows[0].student_id),
      relationship: rows[0].relationship,
    };
  }

  return null;
};
