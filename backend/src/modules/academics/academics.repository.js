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

export const findClassSubjects = async ({
  schoolId,
  academicYearId = null,
  classId = null,
  teacherId = null,
}) => {
  const { rows } = await pool.query(
    `SELECT cs.*, c.name AS class_name, sec.name AS section_name,
            sub.name AS subject_name, sub.code AS subject_code,
            u.name AS teacher_name
     FROM class_subjects cs
     JOIN classes c ON c.id = cs.class_id
     LEFT JOIN sections sec ON sec.id = cs.section_id
     JOIN subjects sub ON sub.id = cs.subject_id
     LEFT JOIN teachers t ON t.id = cs.teacher_id
     LEFT JOIN users u ON u.id = t.user_id
     WHERE cs.school_id = $1
       AND ($2::int IS NULL OR cs.academic_year_id = $2)
       AND ($3::int IS NULL OR cs.class_id = $3)
       AND ($4::int IS NULL OR cs.teacher_id = $4)
     ORDER BY c.display_order ASC, sub.name ASC`,
    [schoolId, academicYearId, classId, teacherId]
  );
  return rows;
};

export const findSchoolExams = async ({ schoolId, academicYearId = null }) => {
  const { rows } = await pool.query(
    `SELECT e.*, ay.name AS academic_year_name
     FROM exams e
     JOIN academic_years ay ON ay.id = e.academic_year_id
     WHERE e.school_id = $1
       AND ($2::int IS NULL OR e.academic_year_id = $2)
     ORDER BY e.start_date DESC, e.id DESC`,
    [schoolId, academicYearId]
  );
  return rows;
};

export const findHomeworkSubmissionsList = async ({ schoolId, homeworkId, studentId = null }) => {
  const { rows } = await pool.query(
    `SELECT hs.*, st.full_name AS student_name, st.scholar_number
     FROM homework_submissions hs
     JOIN students st ON st.id = hs.student_id
     WHERE hs.school_id = $1
       AND hs.homework_id = $2
       AND ($3::int IS NULL OR hs.student_id = $3)
     ORDER BY hs.submitted_at DESC`,
    [schoolId, homeworkId, studentId]
  );
  return rows;
};

export const upsertHomeworkSubmission = async ({
  schoolId,
  homeworkId,
  studentId,
  submittedByUserId,
  submissionText = null,
  attachmentUrl = null,
  attachmentPublicId = null,
}) => {
  const { rows: hwRows } = await pool.query(
    `SELECT id, due_date, academic_year_id FROM homework WHERE id = $1 AND school_id = $2 LIMIT 1`,
    [homeworkId, schoolId]
  );
  const hw = hwRows[0];
  if (!hw) throw new ApiError(404, 'Homework assignment not found');

  const { rows: enrRows } = await pool.query(
    `SELECT id FROM enrollments
     WHERE school_id = $1 AND student_id = $2 AND academic_year_id = $3
     LIMIT 1`,
    [schoolId, studentId, hw.academic_year_id]
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const isLate = String(hw.due_date).slice(0, 10) < todayIso;

  const { rows } = await pool.query(
    `INSERT INTO homework_submissions (
       school_id, homework_id, enrollment_id, student_id, submitted_by_user_id,
       submission_text, attachment_url, attachment_public_id, status, submitted_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
     ON CONFLICT (homework_id, student_id)
     DO UPDATE SET
       submitted_by_user_id = EXCLUDED.submitted_by_user_id,
       submission_text = EXCLUDED.submission_text,
       attachment_url = EXCLUDED.attachment_url,
       attachment_public_id = EXCLUDED.attachment_public_id,
       status = CASE WHEN homework_submissions.status = 'graded' THEN 'graded' ELSE EXCLUDED.status END,
       submitted_at = NOW(),
       updated_at = NOW()
     RETURNING *`,
    [
      schoolId,
      homeworkId,
      enrRows[0]?.id ?? null,
      studentId,
      submittedByUserId,
      submissionText || null,
      attachmentUrl || null,
      attachmentUrl ? attachmentPublicId || `hw-${homeworkId}-${studentId}` : null,
      isLate ? 'late' : 'submitted',
    ]
  );
  return rows[0];
};

export const gradeHomeworkSubmissionById = async ({
  schoolId,
  homeworkId,
  submissionId,
  marksObtained = null,
  teacherFeedback = null,
  status,
  gradedBy,
}) => {
  const { rows } = await pool.query(
    `UPDATE homework_submissions
     SET marks_obtained = COALESCE($4, marks_obtained),
         teacher_feedback = COALESCE($5, teacher_feedback),
         status = $6,
         graded_by = $7,
         graded_at = NOW(),
         updated_at = NOW()
     WHERE id = $1 AND school_id = $2 AND homework_id = $3
     RETURNING *`,
    [submissionId, schoolId, homeworkId, marksObtained, teacherFeedback, status, gradedBy]
  );
  return rows[0] || null;
};

export const findClassTestsWithScores = async ({
  schoolId,
  classId = null,
  sectionId = null,
  studentId = null,
  includeUnpublished = false,
}) => {
  const { rows } = await pool.query(
    `SELECT ct.*, c.name AS class_name, sec.name AS section_name,
            sub.name AS subject_name, sub.code AS subject_code,
            u.name AS teacher_name,
            cts.marks_obtained AS student_marks_obtained,
            cts.is_absent AS student_is_absent,
            cts.remarks AS student_remarks
     FROM class_tests ct
     JOIN classes c ON c.id = ct.class_id
     LEFT JOIN sections sec ON sec.id = ct.section_id
     JOIN subjects sub ON sub.id = ct.subject_id
     JOIN teachers t ON t.id = ct.teacher_id
     JOIN users u ON u.id = t.user_id
     LEFT JOIN class_test_scores cts
       ON cts.class_test_id = ct.id AND cts.student_id = $4
     WHERE ct.school_id = $1
       AND ($2::int IS NULL OR ct.class_id = $2)
       AND ($3::int IS NULL OR ct.section_id IS NULL OR ct.section_id = $3)
       AND ($5::boolean = TRUE OR ct.is_published = TRUE)
     ORDER BY ct.test_date DESC, ct.id DESC
     LIMIT 60`,
    [schoolId, classId, sectionId, studentId, includeUnpublished]
  );
  return rows;
};

export const createClassTestRecord = async ({
  schoolId,
  academicYearId,
  classId,
  sectionId = null,
  subjectId,
  teacherId,
  title,
  topic = null,
  testDate,
  maxMarks,
  isPublished = true,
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
    `INSERT INTO class_tests (
       school_id, academic_year_id, class_id, section_id, subject_id,
       teacher_id, title, topic, test_date, max_marks, is_published
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      schoolId,
      academicYearId,
      classId,
      sectionId,
      subjectId,
      teacherId,
      title,
      topic,
      testDate,
      maxMarks,
      isPublished,
    ]
  );
  return rows[0];
};

export const bulkUpsertClassTestScoresTx = async ({
  schoolId,
  testId,
  entries,
  gradedBy,
}) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: testRows } = await client.query(
      `SELECT id, academic_year_id, class_id, max_marks
       FROM class_tests WHERE id = $1 AND school_id = $2 LIMIT 1`,
      [testId, schoolId]
    );
    const test = testRows[0];
    if (!test) throw new ApiError(404, 'Class test not found');

    const saved = [];
    for (const entry of entries) {
      if (!entry.isAbsent && entry.marksObtained > Number(test.max_marks)) {
        throw new ApiError(400, `marksObtained cannot exceed maxMarks (${test.max_marks})`);
      }
      const { rows: enrRows } = await client.query(
        `SELECT id FROM enrollments
         WHERE school_id = $1 AND student_id = $2 AND academic_year_id = $3
         LIMIT 1`,
        [schoolId, entry.studentId, test.academic_year_id]
      );
      if (!enrRows[0]) {
        throw new ApiError(400, `Student ${entry.studentId} does not have an enrollment for this test year`);
      }

      const { rows } = await client.query(
        `INSERT INTO class_test_scores (
           school_id, class_test_id, enrollment_id, student_id,
           marks_obtained, is_absent, remarks, graded_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (class_test_id, student_id)
         DO UPDATE SET
           marks_obtained = EXCLUDED.marks_obtained,
           is_absent = EXCLUDED.is_absent,
           remarks = EXCLUDED.remarks,
           graded_by = EXCLUDED.graded_by,
           updated_at = NOW()
         RETURNING *`,
        [
          schoolId,
          testId,
          enrRows[0].id,
          entry.studentId,
          entry.isAbsent ? null : entry.marksObtained,
          Boolean(entry.isAbsent),
          entry.remarks || null,
          gradedBy,
        ]
      );
      saved.push(rows[0]);
    }
    await client.query('COMMIT');
    return saved;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const findProjectsWithStudentSubmission = async ({
  schoolId,
  classId = null,
  sectionId = null,
  studentId = null,
}) => {
  const { rows } = await pool.query(
    `SELECT p.*, c.name AS class_name, sec.name AS section_name,
            sub.name AS subject_name, u.name AS teacher_name,
            ps.status AS submission_status,
            ps.submitted_at AS submission_submitted_at,
            ps.marks_obtained AS submission_marks_obtained,
            ps.teacher_feedback AS submission_feedback
     FROM projects p
     JOIN classes c ON c.id = p.class_id
     LEFT JOIN sections sec ON sec.id = p.section_id
     LEFT JOIN subjects sub ON sub.id = p.subject_id
     JOIN teachers t ON t.id = p.teacher_id
     JOIN users u ON u.id = t.user_id
     LEFT JOIN project_submissions ps
       ON ps.project_id = p.id AND ps.student_id = $4
     WHERE p.school_id = $1
       AND ($2::int IS NULL OR p.class_id = $2)
       AND ($3::int IS NULL OR p.section_id IS NULL OR p.section_id = $3)
     ORDER BY p.due_date DESC, p.id DESC
     LIMIT 60`,
    [schoolId, classId, sectionId, studentId]
  );
  return rows;
};

export const createProjectRecord = async ({
  schoolId,
  academicYearId,
  classId,
  sectionId = null,
  subjectId = null,
  teacherId,
  title,
  description,
  assignmentMode = 'individual',
  startDate = null,
  dueDate,
  maxMarks = null,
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
    `INSERT INTO projects (
       school_id, academic_year_id, class_id, section_id, subject_id, teacher_id,
       title, description, assignment_mode, start_date, due_date, max_marks
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::date, CURRENT_DATE), $11, $12)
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
      assignmentMode,
      startDate,
      dueDate,
      maxMarks,
    ]
  );
  return rows[0];
};

export const upsertProjectSubmission = async ({
  schoolId,
  projectId,
  studentId,
  submittedByUserId,
  submissionText = null,
  externalUrl = null,
}) => {
  const { rows: projRows } = await pool.query(
    `SELECT id, academic_year_id, due_date FROM projects WHERE id = $1 AND school_id = $2 LIMIT 1`,
    [projectId, schoolId]
  );
  const project = projRows[0];
  if (!project) throw new ApiError(404, 'Project not found');

  const { rows: enrRows } = await pool.query(
    `SELECT id FROM enrollments WHERE school_id = $1 AND student_id = $2 AND academic_year_id = $3 LIMIT 1`,
    [schoolId, studentId, project.academic_year_id]
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const isLate = String(project.due_date).slice(0, 10) < todayIso;

  const { rows } = await pool.query(
    `INSERT INTO project_submissions (
       school_id, project_id, enrollment_id, student_id, submitted_by_user_id,
       submission_text, external_url, status, submitted_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
     ON CONFLICT (project_id, student_id)
     DO UPDATE SET
       submitted_by_user_id = EXCLUDED.submitted_by_user_id,
       submission_text = EXCLUDED.submission_text,
       external_url = EXCLUDED.external_url,
       submitted_at = NOW(),
       updated_at = NOW()
     RETURNING *`,
    [
      schoolId,
      projectId,
      enrRows[0]?.id ?? null,
      studentId,
      submittedByUserId,
      submissionText || null,
      externalUrl || null,
      isLate ? 'late' : 'submitted',
    ]
  );
  return rows[0];
};

export const findTeacherTimetableSlots = async ({ schoolId, teacherId }) => {
  const { rows } = await pool.query(
    `SELECT tt.*, c.name AS class_name, sec.name AS section_name,
            sub.name AS subject_name, sub.code AS subject_code
     FROM timetables tt
     JOIN classes c ON c.id = tt.class_id
     JOIN sections sec ON sec.id = tt.section_id
     JOIN subjects sub ON sub.id = tt.subject_id
     JOIN academic_years ay ON ay.id = tt.academic_year_id
     WHERE tt.school_id = $1
       AND tt.teacher_id = $2
     ORDER BY COALESCE(ay.is_current, FALSE) DESC, tt.day_of_week ASC, tt.period_number ASC`,
    [schoolId, teacherId]
  );
  return rows;
};

export const findStudentPerformanceSummary = async ({ schoolId, studentId }) => {
  const [examAgg, testAgg, hwAgg, projAgg] = await Promise.all([
    pool.query(
      `SELECT COUNT(m.id)::int AS graded_entries,
              COALESCE(SUM(CASE WHEN m.is_absent = FALSE THEN m.marks_obtained ELSE 0 END), 0)::float AS total_obtained,
              COALESCE(SUM(m.max_marks), 0)::float AS total_max
       FROM marks m
       JOIN exams e ON e.id = m.exam_id
       WHERE m.school_id = $1 AND m.student_id = $2 AND e.is_published = TRUE`,
      [schoolId, studentId]
    ),
    pool.query(
      `SELECT COUNT(cts.id)::int AS tests_taken,
              COALESCE(SUM(CASE WHEN cts.is_absent = FALSE THEN cts.marks_obtained ELSE 0 END), 0)::float AS total_obtained,
              COALESCE(SUM(ct.max_marks), 0)::float AS total_max
       FROM class_test_scores cts
       JOIN class_tests ct ON ct.id = cts.class_test_id
       WHERE cts.school_id = $1 AND cts.student_id = $2 AND ct.is_published = TRUE`,
      [schoolId, studentId]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS submitted_count,
              COUNT(*) FILTER (WHERE status = 'graded')::int AS graded_count
       FROM homework_submissions
       WHERE school_id = $1 AND student_id = $2`,
      [schoolId, studentId]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS submitted_count,
              COUNT(*) FILTER (WHERE status = 'graded')::int AS graded_count
       FROM project_submissions
       WHERE school_id = $1 AND student_id = $2`,
      [schoolId, studentId]
    ),
  ]);

  const eRow = examAgg.rows[0] || { graded_entries: 0, total_obtained: 0, total_max: 0 };
  const tRow = testAgg.rows[0] || { tests_taken: 0, total_obtained: 0, total_max: 0 };
  const examPct = eRow.total_max > 0 ? Number(((eRow.total_obtained / eRow.total_max) * 100).toFixed(2)) : 0;
  const testPct = tRow.total_max > 0 ? Number(((tRow.total_obtained / tRow.total_max) * 100).toFixed(2)) : 0;

  return {
    exams: {
      entriesCount: eRow.graded_entries,
      percentage: examPct,
    },
    classTests: {
      testsTaken: tRow.tests_taken,
      percentage: testPct,
    },
    homework: hwAgg.rows[0] || { submitted_count: 0, graded_count: 0 },
    projects: projAgg.rows[0] || { submitted_count: 0, graded_count: 0 },
  };
};
