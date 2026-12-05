import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../audit/audit.repository.js';

const assertSchoolAcademicContext = async (
  client,
  { schoolId, academicYearId, classId = null, sectionId = null, subjectId = null, teacherId = null }
) => {
  if (academicYearId) {
    const res = await client.query(
      `SELECT id FROM academic_years WHERE id = $1 AND school_id = $2`,
      [academicYearId, schoolId]
    );
    if (!res.rows[0]) throw new ApiError(400, 'Academic year does not belong to this school');
  }
  if (classId) {
    const res = await client.query(
      `SELECT id FROM classes WHERE id = $1 AND school_id = $2`,
      [classId, schoolId]
    );
    if (!res.rows[0]) throw new ApiError(400, 'Class does not belong to this school');
  }
  if (sectionId) {
    const res = await client.query(
      `SELECT id FROM sections WHERE id = $1 AND school_id = $2 AND ($3::int IS NULL OR class_id = $3)`,
      [sectionId, schoolId, classId]
    );
    if (!res.rows[0]) throw new ApiError(400, 'Section does not belong to class in this school');
  }
  if (subjectId) {
    const res = await client.query(
      `SELECT id FROM subjects WHERE id = $1 AND school_id = $2`,
      [subjectId, schoolId]
    );
    if (!res.rows[0]) throw new ApiError(400, 'Subject does not belong to this school');
  }
  if (teacherId) {
    const res = await client.query(
      `SELECT id FROM teachers WHERE id = $1 AND school_id = $2 AND status = 'active'`,
      [teacherId, schoolId]
    );
    if (!res.rows[0]) throw new ApiError(400, 'Active teacher not found in this school');
  }
};

export const assignClassSubjectTx = async ({
  schoolId,
  academicYearId,
  classId,
  sectionId = null,
  subjectId,
  teacherId = null,
}) => {
  await assertSchoolAcademicContext(pool, {
    schoolId,
    academicYearId,
    classId,
    sectionId,
    subjectId,
    teacherId,
  });

  const { rows } = await pool.query(
    `INSERT INTO class_subjects (
       school_id, academic_year_id, class_id, section_id, subject_id, teacher_id
     )
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [schoolId, academicYearId, classId, sectionId, subjectId, teacherId]
  );
  return rows[0];
};

export const createTimetableSlotTx = async ({
  schoolId,
  academicYearId,
  classId,
  sectionId,
  subjectId,
  teacherId,
  dayOfWeek,
  periodNumber,
  startTime,
  endTime,
}) => {
  await assertSchoolAcademicContext(pool, {
    schoolId,
    academicYearId,
    classId,
    sectionId,
    subjectId,
    teacherId,
  });

  const { rows } = await pool.query(
    `INSERT INTO timetables (
       school_id, academic_year_id, class_id, section_id, subject_id,
       teacher_id, day_of_week, period_number, start_time, end_time
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      schoolId,
      academicYearId,
      classId,
      sectionId,
      subjectId,
      teacherId,
      dayOfWeek,
      periodNumber,
      startTime,
      endTime,
    ]
  );
  return rows[0];
};

export const findSectionTimetable = async ({ schoolId, academicYearId, sectionId }) => {
  const { rows } = await pool.query(
    `SELECT tt.*, sub.name AS subject_name, sub.code AS subject_code, u.name AS teacher_name
     FROM timetables tt
     JOIN subjects sub ON sub.id = tt.subject_id
     JOIN teachers t ON t.id = tt.teacher_id
     JOIN users u ON u.id = t.user_id
     WHERE tt.school_id = $1 AND tt.academic_year_id = $2 AND tt.section_id = $3
     ORDER BY tt.day_of_week ASC, tt.period_number ASC`,
    [schoolId, academicYearId, sectionId]
  );
  return rows;
};

export const createExam = async ({
  schoolId,
  academicYearId,
  name,
  examType,
  startDate,
  endDate,
}) => {
  await assertSchoolAcademicContext(pool, { schoolId, academicYearId });

  const { rows } = await pool.query(
    `INSERT INTO exams (school_id, academic_year_id, name, exam_type, start_date, end_date)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [schoolId, academicYearId, name, examType, startDate, endDate]
  );
  return rows[0];
};

export const publishExamById = async ({ schoolId, examId, isPublished, actorUserId, ipAddress }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE exams
       SET is_published = $3
       WHERE id = $1 AND school_id = $2
       RETURNING *`,
      [examId, schoolId, isPublished]
    );
    if (!rows[0]) {
      throw new ApiError(404, 'Exam not found in this school');
    }

    await recordAuditLog(
      {
        schoolId,
        actorUserId,
        entityType: 'exam',
        entityId: examId,
        action: isPublished ? 'exam.published' : 'exam.unpublished',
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

export const bulkUpsertMarksTx = async ({
  schoolId,
  examId,
  classId,
  subjectId,
  maxMarks,
  entries,
  enteredBy,
  ipAddress,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const examRes = await client.query(
      `SELECT id, academic_year_id FROM exams WHERE id = $1 AND school_id = $2`,
      [examId, schoolId]
    );
    const exam = examRes.rows[0];
    if (!exam) {
      throw new ApiError(404, 'Exam not found in this school');
    }

    await assertSchoolAcademicContext(client, { schoolId, classId, subjectId });

    const studentIds = entries.map((e) => e.studentId);
    const enrollRes = await client.query(
      `SELECT id AS enrollment_id, student_id
       FROM enrollments
       WHERE school_id = $1
         AND academic_year_id = $2
         AND class_id = $3
         AND student_id = ANY($4::int[])`,
      [schoolId, exam.academic_year_id, classId, studentIds]
    );

    const enrollmentMap = new Map(enrollRes.rows.map((r) => [r.student_id, r.enrollment_id]));
    const missing = studentIds.filter((id) => !enrollmentMap.has(id));
    if (missing.length > 0) {
      throw new ApiError(
        400,
        `Students not enrolled in selected class/exam year: ${missing.join(', ')}`
      );
    }

    const saved = [];
    for (const entry of entries) {
      const enrollmentId = enrollmentMap.get(entry.studentId);
      const { rows } = await client.query(
        `INSERT INTO marks (
           school_id, exam_id, enrollment_id, student_id, subject_id,
           max_marks, marks_obtained, is_absent, remarks, entered_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (exam_id, enrollment_id, subject_id)
         DO UPDATE SET
           max_marks = EXCLUDED.max_marks,
           marks_obtained = EXCLUDED.marks_obtained,
           is_absent = EXCLUDED.is_absent,
           remarks = EXCLUDED.remarks,
           entered_by = EXCLUDED.entered_by,
           updated_at = NOW()
         RETURNING id, student_id, subject_id, max_marks, marks_obtained, is_absent, remarks`,
        [
          schoolId,
          examId,
          enrollmentId,
          entry.studentId,
          subjectId,
          maxMarks,
          entry.isAbsent ? null : entry.marksObtained,
          Boolean(entry.isAbsent),
          entry.remarks || null,
          enteredBy,
        ]
      );
      saved.push(rows[0]);
    }

    await recordAuditLog(
      {
        schoolId,
        actorUserId: enteredBy,
        entityType: 'exam',
        entityId: examId,
        action: 'marks.upserted',
        metadata: { classId, subjectId, count: saved.length },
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

export const findExamAndStudentMarks = async ({ schoolId, examId, studentId }) => {
  const examRes = await pool.query(
    `SELECT id, name, exam_type, is_published, academic_year_id
     FROM exams WHERE id = $1 AND school_id = $2`,
    [examId, schoolId]
  );
  const exam = examRes.rows[0];
  if (!exam) return { exam: null, marks: [] };

  const marksRes = await pool.query(
    `SELECT m.subject_id, sub.name AS subject_name, sub.code AS subject_code,
            m.max_marks, m.marks_obtained, m.is_absent, m.remarks
     FROM marks m
     JOIN subjects sub ON sub.id = m.subject_id
     WHERE m.school_id = $1 AND m.exam_id = $2 AND m.student_id = $3
     ORDER BY sub.name ASC`,
    [schoolId, examId, studentId]
  );

  return { exam, marks: marksRes.rows };
};

export const findTeacherIdByUserAndSchool = async (userId, schoolId) => {
  const { rows } = await pool.query(
    `SELECT id FROM teachers WHERE user_id = $1 AND school_id = $2 AND status = 'active'`,
    [userId, schoolId]
  );
  return rows[0]?.id || null;
};

export const createHomework = async ({
  schoolId,
  academicYearId,
  classId,
  sectionId = null,
  subjectId,
  teacherId,
  title,
  description,
  attachmentUrl = null,
  dueDate,
}) => {
  await assertSchoolAcademicContext(pool, {
    schoolId,
    academicYearId,
    classId,
    sectionId,
    subjectId,
    teacherId,
  });

  const { rows } = await pool.query(
    `INSERT INTO homework (
       school_id, academic_year_id, class_id, section_id, subject_id,
       teacher_id, title, description, attachment_url, due_date
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      schoolId,
      academicYearId,
      classId,
      sectionId,
      subjectId,
      teacherId,
      title,
      description,
      attachmentUrl,
      dueDate,
    ]
  );
  return rows[0];
};

export const findHomeworkForClass = async ({ schoolId, classId, sectionId = null }) => {
  const { rows } = await pool.query(
    `SELECT hw.*, sub.name AS subject_name, u.name AS teacher_name
     FROM homework hw
     JOIN subjects sub ON sub.id = hw.subject_id
     JOIN teachers t ON t.id = hw.teacher_id
     JOIN users u ON u.id = t.user_id
     WHERE hw.school_id = $1
       AND hw.class_id = $2
       AND ($3::int IS NULL OR hw.section_id IS NULL OR hw.section_id = $3)
     ORDER BY hw.due_date DESC, hw.id DESC`,
    [schoolId, classId, sectionId]
  );
  return rows;
};

export const createSchoolEvent = async ({
  schoolId,
  academicYearId = null,
  title,
  eventType,
  startDate,
  endDate,
  description = null,
  createdBy,
}) => {
  if (academicYearId) {
    await assertSchoolAcademicContext(pool, { schoolId, academicYearId });
  }

  const { rows } = await pool.query(
    `INSERT INTO school_events (
       school_id, academic_year_id, title, event_type, start_date, end_date, description, created_by
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [schoolId, academicYearId, title, eventType, startDate, endDate, description, createdBy]
  );
  return rows[0];
};

export const findSchoolEvents = async ({ schoolId, fromDate = null, toDate = null }) => {
  const { rows } = await pool.query(
    `SELECT * FROM school_events
     WHERE school_id = $1
       AND ($2::date IS NULL OR end_date >= $2)
       AND ($3::date IS NULL OR start_date <= $3)
     ORDER BY start_date ASC`,
    [schoolId, fromDate, toDate]
  );
  return rows;
};
