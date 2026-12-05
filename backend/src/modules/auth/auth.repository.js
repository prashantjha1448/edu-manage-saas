import { pool } from '../../config/db.js';

const USER_AUTH_COLUMNS = 'id, name, email, phone, password_hash, is_active';

export const findUserByEmail = async (email) => {
  const { rows } = await pool.query(
    `SELECT ${USER_AUTH_COLUMNS} FROM users WHERE LOWER(email) = $1`,
    [email]
  );
  return rows[0] || null;
};

export const findUserByPhone = async (phone) => {
  const { rows } = await pool.query(
    `SELECT ${USER_AUTH_COLUMNS} FROM users WHERE phone = $1`,
    [phone]
  );
  return rows[0] || null;
};

export const findUserById = async (userId) => {
  const { rows } = await pool.query(
    'SELECT id, name, email, phone, is_active FROM users WHERE id = $1',
    [userId]
  );
  return rows[0] || null;
};

export const findUserSchoolRoles = async (userId) => {
  const { rows } = await pool.query(
    `SELECT usr.school_id, s.name AS school_name, s.code AS school_code, usr.role
     FROM user_school_roles usr
     JOIN schools s ON s.id = usr.school_id
     WHERE usr.user_id = $1 AND usr.is_active = TRUE
     ORDER BY usr.school_id, usr.role`,
    [userId]
  );
  return rows;
};

export const findUserRolesInSchool = async (userId, schoolId) => {
  const { rows } = await pool.query(
    `SELECT role
     FROM user_school_roles
     WHERE user_id = $1 AND school_id = $2 AND is_active = TRUE`,
    [userId, schoolId]
  );
  return rows.map((r) => r.role);
};

// Feature 2: Lookup by Employee ID (teachers/staff) or Scholar ID (students)
export const findUsersByCode = async (code, schoolCode = null) => {
  const params = [code];
  const schoolFilter = schoolCode ? 'AND UPPER(s.code) = $2' : '';
  if (schoolCode) params.push(schoolCode.trim().toUpperCase());

  const { rows } = await pool.query(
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

export const saveRefreshToken = async ({ userId, tokenHash, expiresAt, userAgent, ipAddress }) => {
  await pool.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tokenHash, expiresAt, userAgent || null, ipAddress || null]
  );
};

export const findRefreshTokenByHash = async (tokenHash) => {
  const { rows } = await pool.query(
    `SELECT id, user_id, token_hash, expires_at, revoked_at, replaced_by_token_hash
     FROM refresh_tokens
     WHERE token_hash = $1`,
    [tokenHash]
  );
  return rows[0] || null;
};

export const revokeRefreshToken = async (tokenHash, replacedByHash = null) => {
  await pool.query(
    `UPDATE refresh_tokens
     SET revoked_at = NOW(), replaced_by_token_hash = $2
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash, replacedByHash]
  );
};

export const revokeAllUserRefreshTokens = async (userId) => {
  await pool.query(
    `UPDATE refresh_tokens
     SET revoked_at = NOW()
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId]
  );
};
