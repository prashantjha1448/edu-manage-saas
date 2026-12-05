import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';

export const bulkUpsertStudentAttendanceTx = async ({
  schoolId,
  classId,
  sectionId = null,
  attendanceDate,
  records,
  markedBy,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const classRes = await client.query(
      `SELECT id FROM classes WHERE id = $1 AND school_id = $2`,
      [classId, schoolId]
    );
    if (!classRes.rows[0]) {
      throw new ApiError(400, 'Class does not belong to this school');
    }

    if (sectionId !== null) {
      const secRes = await client.query(
        `SELECT id FROM sections WHERE id = $1 AND school_id = $2 AND class_id = $3`,
        [sectionId, schoolId, classId]
      );
      if (!secRes.rows[0]) {
        throw new ApiError(400, 'Section does not belong to class in this school');
      }
    }

    const studentIds = records.map((r) => r.studentId);
    const enrollRes = await client.query(
      `SELECT e.id AS enrollment_id, e.student_id
       FROM enrollments e
       JOIN students s ON s.id = e.student_id
       WHERE e.school_id = $1
         AND e.class_id = $2
         AND ($3::int IS NULL OR e.section_id = $3)
         AND e.status = 'active'
         AND s.status = 'active'
         AND e.student_id = ANY($4::int[])`,
      [schoolId, classId, sectionId, studentIds]
    );

    const enrollmentByStudent = new Map(
      enrollRes.rows.map((row) => [row.student_id, row.enrollment_id])
    );

    const missingIds = studentIds.filter((id) => !enrollmentByStudent.has(id));
    if (missingIds.length > 0) {
      throw new ApiError(
        400,
        `Students not actively enrolled in selected class/section: ${missingIds.join(', ')}`
      );
    }

    const saved = [];
    for (const item of records) {
      const enrollmentId = enrollmentByStudent.get(item.studentId);
      const { rows } = await client.query(
        `INSERT INTO student_attendance (
           school_id, student_id, enrollment_id, attendance_date, status, remarks, marked_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (student_id, attendance_date)
         DO UPDATE SET
           enrollment_id = EXCLUDED.enrollment_id,
           status = EXCLUDED.status,
           remarks = EXCLUDED.remarks,
           marked_by = EXCLUDED.marked_by,
           updated_at = NOW()
         RETURNING id, student_id, enrollment_id, attendance_date, status, remarks`,
        [
          schoolId,
          item.studentId,
          enrollmentId,
          attendanceDate,
          item.status,
          item.remarks || null,
          markedBy,
        ]
      );
      saved.push(rows[0]);
    }

    await recordAuditLog(
      {
        schoolId,
        actorUserId: markedBy,
        entityType: 'student_attendance',
        entityId: classId,
        action: 'attendance.students_marked',
        metadata: { attendanceDate, sectionId, count: saved.length },
        ipAddress,
      },
      client
    );

    await client.query('COMMIT');
    return saved;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findClassAttendanceByDate = async ({
  schoolId,
  classId,
  sectionId = null,
  attendanceDate,
}) => {
  const { rows } = await pool.query(
    `SELECT s.id AS student_id, s.scholar_number, s.full_name,
            e.id AS enrollment_id, e.roll_number,
            sa.status, sa.remarks, sa.marked_by, sa.updated_at
     FROM enrollments e
     JOIN students s ON s.id = e.student_id
     LEFT JOIN student_attendance sa
       ON sa.student_id = s.id AND sa.attendance_date = $4
     WHERE e.school_id = $1
       AND e.class_id = $2
       AND ($3::int IS NULL OR e.section_id = $3)
       AND e.status = 'active'
       AND s.status = 'active'
     ORDER BY e.roll_number NULLS LAST, s.full_name ASC`,
    [schoolId, classId, sectionId, attendanceDate]
  );
  return rows;
};

export const findStudentAttendanceRange = async ({
  schoolId,
  studentId,
  fromDate,
  toDate,
}) => {
  const { rows } = await pool.query(
    `SELECT id, attendance_date, status, remarks, enrollment_id, updated_at
     FROM student_attendance
     WHERE school_id = $1
       AND student_id = $2
       AND attendance_date BETWEEN $3 AND $4
     ORDER BY attendance_date DESC`,
    [schoolId, studentId, fromDate, toDate]
  );
  return rows;
};

export const upsertEmployeeAttendanceTx = async ({
  schoolId,
  employeeType,
  employeeId,
  attendanceDate,
  status,
  checkInAt = null,
  checkOutAt = null,
  remarks = null,
  markedBy,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const isTeacher = employeeType === 'teacher';
    const table = isTeacher ? 'teachers' : 'staff';
    const empRes = await client.query(
      `SELECT id, status FROM ${table} WHERE id = $1 AND school_id = $2`,
      [employeeId, schoolId]
    );
    if (!empRes.rows[0]) {
      throw new ApiError(404, `${isTeacher ? 'Teacher' : 'Staff member'} not found in this school`);
    }

    const teacherId = isTeacher ? employeeId : null;
    const staffId = isTeacher ? null : employeeId;
    const conflictTarget = isTeacher
      ? '(teacher_id, attendance_date) WHERE teacher_id IS NOT NULL'
      : '(staff_id, attendance_date) WHERE staff_id IS NOT NULL';

    const { rows } = await client.query(
      `INSERT INTO employee_attendance (
         school_id, teacher_id, staff_id, attendance_date, status, check_in_at, check_out_at, remarks, marked_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT ${conflictTarget}
       DO UPDATE SET
         status = EXCLUDED.status,
         check_in_at = COALESCE(EXCLUDED.check_in_at, employee_attendance.check_in_at),
         check_out_at = COALESCE(EXCLUDED.check_out_at, employee_attendance.check_out_at),
         remarks = EXCLUDED.remarks,
         marked_by = EXCLUDED.marked_by,
         updated_at = NOW()
       RETURNING id, school_id, teacher_id, staff_id, attendance_date, status, check_in_at, check_out_at, remarks`,
      [schoolId, teacherId, staffId, attendanceDate, status, checkInAt, checkOutAt, remarks, markedBy]
    );

    await recordAuditLog(
      {
        schoolId,
        actorUserId: markedBy,
        entityType: 'employee_attendance',
        entityId: rows[0].id,
        action: 'attendance.employee_marked',
        metadata: { employeeType, employeeId, attendanceDate, status },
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

export const findEmployeeAttendanceByDate = async ({ schoolId, attendanceDate, employeeType = null }) => {
  const { rows } = await pool.query(
    `SELECT ea.id, ea.attendance_date, ea.status, ea.check_in_at, ea.check_out_at, ea.remarks,
            CASE WHEN ea.teacher_id IS NOT NULL THEN 'teacher' ELSE st.staff_type END AS employee_role,
            COALESCE(ea.teacher_id, ea.staff_id) AS employee_id,
            COALESCE(t.employee_code, st.employee_code) AS employee_code,
            COALESCE(tu.name, st.full_name) AS employee_name
     FROM employee_attendance ea
     LEFT JOIN teachers t ON t.id = ea.teacher_id
     LEFT JOIN users tu ON tu.id = t.user_id
     LEFT JOIN staff st ON st.id = ea.staff_id
     WHERE ea.school_id = $1
       AND ea.attendance_date = $2
       AND (
         $3::text IS NULL
         OR ($3 = 'teacher' AND ea.teacher_id IS NOT NULL)
         OR ($3 = 'staff' AND ea.staff_id IS NOT NULL)
       )
     ORDER BY employee_name ASC`,
    [schoolId, attendanceDate, employeeType]
  );
  return rows;
};
