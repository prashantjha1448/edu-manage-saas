import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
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

export const createClass = async ({ schoolId, name, displayOrder, allowStudentLogin }) => {
  const { rows } = await pool.query(
    `INSERT INTO classes (school_id, name, display_order, allow_student_login)
     VALUES ($1, $2, $3, $4)
     RETURNING id, school_id, name, display_order, allow_student_login, created_at`,
    [schoolId, name, displayOrder, allowStudentLogin]
  );
  return rows[0];
};

export const findClassesBySchool = async (schoolId) => {
  const { rows } = await pool.query(
    `SELECT id, school_id, name, display_order, allow_student_login, created_at
     FROM classes
     WHERE school_id = $1
     ORDER BY display_order ASC, name ASC`,
    [schoolId]
  );
  return rows;
};

export const updateClassById = async ({
  schoolId,
  classId,
  name,
  displayOrder,
  allowStudentLogin,
}) => {
  const { rows } = await pool.query(
    `UPDATE classes
     SET name = COALESCE($3, name),
         display_order = COALESCE($4, display_order),
         allow_student_login = COALESCE($5, allow_student_login)
     WHERE id = $1 AND school_id = $2
     RETURNING id, school_id, name, display_order, allow_student_login, created_at`,
    [
      classId,
      schoolId,
      name ?? null,
      displayOrder ?? null,
      allowStudentLogin ?? null,
    ]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Class not found in this school');
  }
  return rows[0];
};

export const createSection = async ({ schoolId, classId, name, capacity = null }) => {
  const classRes = await pool.query(
    `SELECT id FROM classes WHERE id = $1 AND school_id = $2`,
    [classId, schoolId]
  );
  if (!classRes.rows[0]) {
    throw new ApiError(404, 'Class not found in this school');
  }

  const { rows } = await pool.query(
    `INSERT INTO sections (school_id, class_id, name, capacity)
     VALUES ($1, $2, $3, $4)
     RETURNING id, school_id, class_id, name, capacity, created_at`,
    [schoolId, classId, name, capacity]
  );
  return rows[0];
};

export const findSectionsByClass = async ({ schoolId, classId }) => {
  const { rows } = await pool.query(
    `SELECT id, school_id, class_id, name, capacity, created_at
     FROM sections
     WHERE school_id = $1 AND class_id = $2
     ORDER BY name ASC`,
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
