import { pool } from '../../config/db.js';

export const resolveActorProfilesForLeave = async (userId, schoolId, db = pool) => {
  const [teacherRes, staffRes, studentRes, parentChildrenRes] = await Promise.all([
    db.query(
      `SELECT id FROM teachers WHERE user_id = $1 AND school_id = $2 AND status = 'active' LIMIT 1`,
      [userId, schoolId]
    ),
    db.query(
      `SELECT id, staff_type FROM staff WHERE user_id = $1 AND school_id = $2 AND status = 'active' LIMIT 1`,
      [userId, schoolId]
    ),
    db.query(
      `SELECT id FROM students WHERE user_id = $1 AND school_id = $2 AND status = 'active' LIMIT 1`,
      [userId, schoolId]
    ),
    db.query(
      `SELECT st.id
       FROM parents p
       JOIN parent_student_relationships psr ON psr.parent_id = p.id
       JOIN students st ON st.id = psr.student_id
       WHERE p.user_id = $1 AND st.school_id = $2 AND st.status = 'active'
       ORDER BY st.id`,
      [userId, schoolId]
    ),
  ]);

  return {
    teacherId: teacherRes.rows[0]?.id ?? null,
    staffId: staffRes.rows[0]?.id ?? null,
    studentId: studentRes.rows[0]?.id ?? null,
    parentStudentIds: parentChildrenRes.rows.map((r) => Number(r.id)),
  };
};

export const insertLeaveRecord = async (
  {
    schoolId,
    teacherId = null,
    staffId = null,
    studentId = null,
    appliedByUserId,
    leaveType,
    startDate,
    endDate,
    reason,
  },
  db = pool
) => {
  const { rows } = await db.query(
    `INSERT INTO leaves (
       school_id, teacher_id, staff_id, student_id, applied_by_user_id,
       leave_type, start_date, end_date, reason
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      schoolId,
      teacherId,
      staffId,
      studentId,
      appliedByUserId,
      leaveType,
      startDate,
      endDate,
      reason,
    ]
  );
  return rows[0];
};

export const findLeavesByScope = async (
  { schoolId, teacherId = null, staffId = null, studentIds = null, includeAll = false, includeStudentPending = false },
  db = pool
) => {
  if (includeAll) {
    const { rows } = await db.query(
      `SELECT l.*,
              COALESCE(st.full_name, u_t.name, sf.full_name, u_app.name) AS applicant_name,
              CASE
                WHEN l.student_id IS NOT NULL THEN 'student'
                WHEN l.teacher_id IS NOT NULL THEN 'teacher'
                ELSE 'staff'
              END AS applicant_role
       FROM leaves l
       LEFT JOIN students st ON st.id = l.student_id
       LEFT JOIN teachers t ON t.id = l.teacher_id
       LEFT JOIN users u_t ON u_t.id = t.user_id
       LEFT JOIN staff sf ON sf.id = l.staff_id
       LEFT JOIN users u_app ON u_app.id = l.applied_by_user_id
       WHERE l.school_id = $1
       ORDER BY l.created_at DESC, l.id DESC
       LIMIT 60`,
      [schoolId]
    );
    return rows;
  }

  const { rows } = await db.query(
    `SELECT l.*,
            COALESCE(st.full_name, u_t.name, sf.full_name, u_app.name) AS applicant_name,
            CASE
              WHEN l.student_id IS NOT NULL THEN 'student'
              WHEN l.teacher_id IS NOT NULL THEN 'teacher'
              ELSE 'staff'
            END AS applicant_role
     FROM leaves l
     LEFT JOIN students st ON st.id = l.student_id
     LEFT JOIN teachers t ON t.id = l.teacher_id
     LEFT JOIN users u_t ON u_t.id = t.user_id
     LEFT JOIN staff sf ON sf.id = l.staff_id
     LEFT JOIN users u_app ON u_app.id = l.applied_by_user_id
     WHERE l.school_id = $1
       AND (
         ($2::int IS NOT NULL AND l.teacher_id = $2)
         OR ($3::int IS NOT NULL AND l.staff_id = $3)
         OR ($4::int[] IS NOT NULL AND l.student_id = ANY($4::int[]))
         OR ($5::boolean = TRUE AND l.student_id IS NOT NULL)
       )
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT 60`,
    [schoolId, teacherId, staffId, studentIds && studentIds.length > 0 ? studentIds : null, includeStudentPending]
  );
  return rows;
};

export const findLeaveById = async (leaveId, schoolId, db = pool) => {
  const { rows } = await db.query(
    `SELECT * FROM leaves WHERE id = $1 AND school_id = $2 LIMIT 1`,
    [leaveId, schoolId]
  );
  return rows[0] || null;
};

export const updateLeaveStatusById = async (
  { leaveId, schoolId, status, reviewedBy, reviewNote = null },
  db = pool
) => {
  const { rows } = await db.query(
    `UPDATE leaves
     SET status = $3,
         reviewed_by = $4,
         reviewed_at = NOW(),
         review_note = COALESCE($5, review_note),
         updated_at = NOW()
     WHERE id = $1 AND school_id = $2
     RETURNING *`,
    [leaveId, schoolId, status, reviewedBy, reviewNote]
  );
  return rows[0] || null;
};
