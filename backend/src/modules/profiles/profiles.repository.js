import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';

export const findMyFullProfile = async (userId) => {
  const { rows } = await pool.query(
    `SELECT id, name, email, phone, avatar_url, bio, is_active, created_at
     FROM users WHERE id = $1`,
    [userId]
  );
  return rows[0] || null;
};

export const updateMyProfileById = async ({ userId, name, bio, avatarUrl }) => {
  const { rows } = await pool.query(
    `UPDATE users
     SET name = COALESCE($2, name),
         bio = COALESCE($3, bio),
         avatar_url = COALESCE($4, avatar_url)
     WHERE id = $1
     RETURNING id, name, email, phone, avatar_url, bio`,
    [userId, name ?? null, bio ?? null, avatarUrl ?? null]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'User not found');
  }
  return rows[0];
};

export const updateTeacherBioByUser = async ({ schoolId, userId, bio }) => {
  const { rows } = await pool.query(
    `UPDATE teachers
     SET bio = $3
     WHERE school_id = $1 AND user_id = $2
     RETURNING id, school_id, user_id, employee_code, qualification, specialization, bio`,
    [schoolId, userId, bio]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Teacher profile not found in this school');
  }
  return rows[0];
};

export const updateStudentPhotoById = async ({ schoolId, studentId, photoUrl }) => {
  const { rows } = await pool.query(
    `UPDATE students
     SET photo_url = $3
     WHERE id = $1 AND school_id = $2
     RETURNING id, school_id, scholar_number, full_name, photo_url`,
    [studentId, schoolId, photoUrl]
  );
  if (!rows[0]) {
    throw new ApiError(404, 'Student not found in this school');
  }
  return rows[0];
};
