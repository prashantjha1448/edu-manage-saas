import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { consumeVerifiedOtp } from '../otp/otp.service.js';

export const findStudentWithActiveEnrollment = async (studentId, schoolId) => {
  const { rows } = await pool.query(
    `SELECT s.id, s.school_id, s.user_id, s.scholar_number, s.full_name, s.status AS student_status,
            e.id AS enrollment_id, e.academic_year_id, e.class_id, e.section_id, e.roll_number,
            c.name AS class_name, c.allow_student_login,
            ay.name AS academic_year_name
     FROM students s
     LEFT JOIN enrollments e
       ON e.student_id = s.id AND e.school_id = s.school_id AND e.status = 'active'
     LEFT JOIN classes c ON c.id = e.class_id
     LEFT JOIN academic_years ay ON ay.id = e.academic_year_id
     WHERE s.id = $1 AND s.school_id = $2
     ORDER BY e.enrolled_at DESC NULLS LAST
     LIMIT 1`,
    [studentId, schoolId]
  );
  return rows[0] || null;
};

export const isUserParentOfStudent = async (userId, studentId) => {
  const { rows } = await pool.query(
    `SELECT 1
     FROM parent_student_relationships psr
     JOIN parents p ON p.id = psr.parent_id
     WHERE p.user_id = $1 AND psr.student_id = $2
     LIMIT 1`,
    [userId, studentId]
  );
  return rows.length > 0;
};

export const promoteStudentEnrollmentTx = async ({
  schoolId,
  studentId,
  targetAcademicYearId,
  targetClassId,
  targetSectionId = null,
  rollNumber = null,
  outcomeStatus = 'promoted',
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const studentRes = await client.query(
      `SELECT id, status FROM students WHERE id = $1 AND school_id = $2 FOR UPDATE`,
      [studentId, schoolId]
    );
    const student = studentRes.rows[0];
    if (!student) {
      throw new ApiError(404, 'Student not found in this school');
    }
    if (student.status !== 'active') {
      throw new ApiError(400, 'Only active students can be promoted');
    }

    const yearRes = await client.query(
      `SELECT id, name FROM academic_years WHERE id = $1 AND school_id = $2`,
      [targetAcademicYearId, schoolId]
    );
    if (!yearRes.rows[0]) {
      throw new ApiError(400, 'Target academic year does not belong to this school');
    }

    const classRes = await client.query(
      `SELECT id, name, allow_student_login, is_active FROM classes WHERE id = $1 AND school_id = $2`,
      [targetClassId, schoolId]
    );
    const targetClass = classRes.rows[0];
    if (!targetClass) {
      throw new ApiError(400, 'Target class does not belong to this school');
    }
    if (targetClass.is_active === false) {
      throw new ApiError(400, 'Target class is inactive and cannot accept promotions');
    }

    if (targetSectionId !== null) {
      const sectionRes = await client.query(
        `SELECT id, is_active FROM sections WHERE id = $1 AND school_id = $2 AND class_id = $3`,
        [targetSectionId, schoolId, targetClassId]
      );
      if (!sectionRes.rows[0]) {
        throw new ApiError(400, 'Target section does not belong to target class in this school');
      }
      if (sectionRes.rows[0].is_active === false) {
        throw new ApiError(400, 'Target section is inactive and cannot accept promotions');
      }
    }

    await client.query(
      `UPDATE enrollments
       SET status = $1
       WHERE student_id = $2 AND school_id = $3 AND status = 'active'`,
      [outcomeStatus, studentId, schoolId]
    );

    const insertRes = await client.query(
      `INSERT INTO enrollments (
         school_id, student_id, academic_year_id, class_id, section_id, roll_number, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'active')
       RETURNING id, school_id, student_id, academic_year_id, class_id, section_id, roll_number, status, enrolled_at`,
      [schoolId, studentId, targetAcademicYearId, targetClassId, targetSectionId, rollNumber]
    );

    await client.query('COMMIT');
    return {
      enrollment: insertRes.rows[0],
      targetClass,
      targetAcademicYear: yearRes.rows[0],
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const activateStudentAccountTx = async ({
  schoolId,
  studentId,
  phone,
  passwordHash,
  otpId,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const studentRes = await client.query(
      `SELECT s.id, s.full_name, s.user_id, s.status AS student_status,
              c.allow_student_login
       FROM students s
       LEFT JOIN enrollments e
         ON e.student_id = s.id AND e.school_id = s.school_id AND e.status = 'active'
       LEFT JOIN classes c ON c.id = e.class_id
       WHERE s.id = $1 AND s.school_id = $2
       FOR UPDATE OF s`,
      [studentId, schoolId]
    );

    const student = studentRes.rows[0];
    if (!student) {
      throw new ApiError(404, 'Student not found in this school');
    }
    if (student.student_status !== 'active') {
      throw new ApiError(403, 'Inactive student cannot activate login');
    }
    if (!student.allow_student_login) {
      throw new ApiError(403, 'Student class is not eligible for independent login');
    }
    if (student.user_id !== null) {
      throw new ApiError(409, 'Student login account is already activated');
    }

    await consumeVerifiedOtp(otpId, client);

    const userRes = await client.query(
      `INSERT INTO users (name, phone, password_hash, is_active)
       VALUES ($1, $2, $3, TRUE)
       RETURNING id, name, email, phone, is_active`,
      [student.full_name, phone, passwordHash]
    );
    const createdUser = userRes.rows[0];

    await client.query(
      `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
       VALUES ($1, $2, 'student', TRUE)`,
      [createdUser.id, schoolId]
    );

    await client.query(
      `UPDATE students
       SET user_id = $1
       WHERE id = $2 AND school_id = $3`,
      [createdUser.id, studentId, schoolId]
    );

    await client.query('COMMIT');
    return createdUser;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};
