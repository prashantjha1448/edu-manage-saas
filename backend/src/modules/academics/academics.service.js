import { ApiError } from '../../utils/ApiError.js';
import { cacheAside, cacheKeys, invalidateCache } from '../../utils/cache.js';
import {
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
} from '../students/students.repository.js';
import { assertCanAccessStudent } from '../students/students.service.js';
import {
  assignClassSubjectTx,
  bulkUpsertMarksTx,
  createExam,
  createHomework,
  createSchoolEvent,
  createTimetableSlotTx,
  findExamAndStudentMarks,
  findHomeworkForClass,
  findSchoolEvents,
  findSectionTimetable,
  findTeacherIdByUserAndSchool,
  publishExamById,
} from './academics.repository.js';

const defaultDeps = {
  assignClassSubjectTx,
  createTimetableSlotTx,
  findSectionTimetable,
  createExam,
  publishExamById,
  bulkUpsertMarksTx,
  findExamAndStudentMarks,
  findTeacherIdByUserAndSchool,
  createHomework,
  findHomeworkForClass,
  createSchoolEvent,
  findSchoolEvents,
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
};

export const calculateGrade = (percentage) => {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B';
  if (percentage >= 60) return 'C';
  if (percentage >= 40) return 'D';
  return 'F';
};

export const computeMarksheetSummary = (marks) => {
  let totalMax = 0;
  let totalObtained = 0;

  for (const row of marks) {
    totalMax += Number(row.max_marks);
    if (!row.is_absent && row.marks_obtained !== null) {
      totalObtained += Number(row.marks_obtained);
    }
  }

  const percentage =
    totalMax > 0 ? Number(((totalObtained / totalMax) * 100).toFixed(2)) : 0;

  return {
    subjectsCount: marks.length,
    totalMax,
    totalObtained,
    percentage,
    grade: calculateGrade(percentage),
  };
};

export const assignClassSubject = async (params, deps = defaultDeps) =>
  deps.assignClassSubjectTx(params);

export const addTimetableSlot = async (params, deps = defaultDeps) => {
  if (params.endTime <= params.startTime) {
    throw new ApiError(400, 'endTime must be after startTime');
  }
  const slot = await deps.createTimetableSlotTx(params);
  await invalidateCache(
    cacheKeys.sectionTimetable(params.schoolId, params.academicYearId, params.sectionId)
  );
  return slot;
};

export const getSectionTimetable = async (params, deps = defaultDeps) =>
  cacheAside({
    key: cacheKeys.sectionTimetable(params.schoolId, params.academicYearId, params.sectionId),
    ttlSeconds: 300,
    fetcher: () => deps.findSectionTimetable(params),
  });

export const addExam = async (params, deps = defaultDeps) => {
  if (params.endDate < params.startDate) {
    throw new ApiError(400, 'endDate cannot be before startDate');
  }
  return deps.createExam({ ...params, name: params.name.trim() });
};

export const setExamPublished = async (params, deps = defaultDeps) =>
  deps.publishExamById(params);

export const submitBulkMarks = async (
  { schoolId, examId, classId, subjectId, maxMarks, entries, enteredBy, ipAddress },
  deps = defaultDeps
) => {
  const uniqueIds = new Set(entries.map((e) => e.studentId));
  if (uniqueIds.size !== entries.length) {
    throw new ApiError(400, 'Duplicate studentId entries in marks payload');
  }

  for (const entry of entries) {
    if (!entry.isAbsent && (entry.marksObtained === undefined || entry.marksObtained === null)) {
      throw new ApiError(400, `marksObtained is required for present student ${entry.studentId}`);
    }
    if (!entry.isAbsent && entry.marksObtained > maxMarks) {
      throw new ApiError(
        400,
        `marksObtained (${entry.marksObtained}) cannot exceed maxMarks (${maxMarks})`
      );
    }
  }

  const saved = await deps.bulkUpsertMarksTx({
    schoolId,
    examId,
    classId,
    subjectId,
    maxMarks,
    entries,
    enteredBy,
    ipAddress,
  });

  return { examId, classId, subjectId, count: saved.length, records: saved };
};

export const getStudentExamResult = async (
  { schoolId, examId, studentId, actorUserId, actorRoles },
  deps = defaultDeps
) => {
  const student = await deps.findStudentWithActiveEnrollment(studentId, schoolId);
  if (!student) {
    throw new ApiError(404, 'Student not found in this school');
  }

  const isStaff = actorRoles.some((r) => ['admin', 'teacher'].includes(r));
  const isSelf = student.user_id !== null && student.user_id === actorUserId;
  if (!isSelf && !isStaff) {
    await assertCanAccessStudent(
      { userId: actorUserId, schoolRoles: actorRoles, studentId },
      { isUserParentOfStudent: deps.isUserParentOfStudent }
    );
  }

  const { exam, marks } = await deps.findExamAndStudentMarks({
    schoolId,
    examId,
    studentId,
  });
  if (!exam) {
    throw new ApiError(404, 'Exam not found in this school');
  }
  if (!exam.is_published && !isStaff) {
    throw new ApiError(403, 'Exam results are not published yet');
  }

  return {
    exam,
    student: {
      id: student.id,
      scholarNumber: student.scholar_number,
      fullName: student.full_name,
    },
    summary: computeMarksheetSummary(marks),
    marks,
  };
};

export const postHomework = async (
  {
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
    actorUserId,
    actorRoles,
  },
  deps = defaultDeps
) => {
  let resolvedTeacherId = teacherId;
  if (!resolvedTeacherId && actorRoles.includes('teacher')) {
    resolvedTeacherId = await deps.findTeacherIdByUserAndSchool(actorUserId, schoolId);
  }
  if (!resolvedTeacherId) {
    throw new ApiError(400, 'Valid teacherId is required');
  }

  return deps.createHomework({
    schoolId,
    academicYearId,
    classId,
    sectionId: sectionId ?? null,
    subjectId,
    teacherId: resolvedTeacherId,
    title: title.trim(),
    description: description.trim(),
    attachmentUrl: attachmentUrl || null,
    dueDate,
  });
};

export const getClassHomework = async (params, deps = defaultDeps) =>
  deps.findHomeworkForClass(params);

export const addSchoolEvent = async (params, deps = defaultDeps) => {
  if (params.endDate < params.startDate) {
    throw new ApiError(400, 'endDate cannot be before startDate');
  }
  return deps.createSchoolEvent({
    ...params,
    title: params.title.trim(),
  });
};

export const listSchoolEvents = async (params, deps = defaultDeps) =>
  deps.findSchoolEvents(params);
