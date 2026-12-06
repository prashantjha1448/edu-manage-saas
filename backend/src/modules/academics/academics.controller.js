import {
  assignClassSubjectSchema,
  bulkMarksSchema,
  classSubjectsQuerySchema,
  classTestBulkScoresSchema,
  classTestParamSchema,
  classTestsQuerySchema,
  createClassTestSchema,
  createEventSchema,
  createExamSchema,
  createHomeworkSchema,
  createProjectSchema,
  createTimetableSlotSchema,
  eventsQuerySchema,
  examParamSchema,
  examResultParamSchema,
  examsQuerySchema,
  gradeHomeworkSchema,
  homeworkGradeParamSchema,
  homeworkParamSchema,
  homeworkQuerySchema,
  projectParamSchema,
  projectsQuerySchema,
  publishExamSchema,
  schoolParamSchema,
  studentPerfParamSchema,
  submitHomeworkSchema,
  submitProjectSchema,
  timetableQuerySchema,
} from './academics.schema.js';
import {
  addClassTest,
  addExam,
  addProject,
  addSchoolEvent,
  addTimetableSlot,
  assignClassSubject,
  getClassHomework,
  getHomeworkSubmissions,
  getSectionTimetable,
  getStudentExamResult,
  getStudentPerformance,
  getTeacherOwnTimetable,
  listClassSubjects,
  listClassTests,
  listProjects,
  listSchoolEvents,
  listSchoolExams,
  postHomework,
  reviewHomeworkSubmission,
  setExamPublished,
  submitBulkMarks,
  submitClassTestScores,
  submitHomeworkWork,
  submitProjectWork,
} from './academics.service.js';

export const createClassSubject = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = assignClassSubjectSchema.parse(req.body);
  const data = await assignClassSubject({ schoolId, ...body });
  res.status(201).json({ success: true, data });
};

export const createTimetableSlot = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createTimetableSlotSchema.parse(req.body);
  const data = await addTimetableSlot({ schoolId, ...body });
  res.status(201).json({ success: true, data });
};

export const getTimetable = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const query = timetableQuerySchema.parse(req.query);
  const data = await getSectionTimetable({ schoolId, ...query });
  res.status(200).json({ success: true, data });
};

export const createSchoolExam = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createExamSchema.parse(req.body);
  const data = await addExam({ schoolId, ...body });
  res.status(201).json({ success: true, data });
};

export const toggleExamPublish = async (req, res) => {
  const { schoolId, examId } = examParamSchema.parse(req.params);
  const { isPublished } = publishExamSchema.parse(req.body);
  const data = await setExamPublished({
    schoolId,
    examId,
    isPublished,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const upsertExamMarks = async (req, res) => {
  const { schoolId, examId } = examParamSchema.parse(req.params);
  const body = bulkMarksSchema.parse(req.body);
  const data = await submitBulkMarks({
    schoolId,
    examId,
    ...body,
    enteredBy: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getExamResult = async (req, res) => {
  const { schoolId, examId, studentId } = examResultParamSchema.parse(req.params);
  const data = await getStudentExamResult({
    schoolId,
    examId,
    studentId,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};

export const createClassHomework = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createHomeworkSchema.parse(req.body);
  const data = await postHomework({
    schoolId,
    ...body,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(201).json({ success: true, data });
};

export const listClassHomework = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const query = homeworkQuerySchema.parse(req.query);
  const data = await getClassHomework({ schoolId, ...query });
  res.status(200).json({ success: true, data });
};

export const createCalendarEvent = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createEventSchema.parse(req.body);
  const data = await addSchoolEvent({
    schoolId,
    ...body,
    createdBy: req.user.id,
  });
  res.status(201).json({ success: true, data });
};

export const getCalendarEvents = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { from, to } = eventsQuerySchema.parse(req.query);
  const data = await listSchoolEvents({
    schoolId,
    fromDate: from || null,
    toDate: to || null,
  });
  res.status(200).json({ success: true, data });
};

export const getClassSubjects = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const query = classSubjectsQuerySchema.parse(req.query);
  const data = await listClassSubjects({
    schoolId,
    academicYearId: query.academicYearId || null,
    classId: query.classId || null,
    mine: query.mine === 'true',
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};

export const getMyTeacherTimetable = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await getTeacherOwnTimetable({ schoolId, actorUserId: req.user.id });
  res.status(200).json({ success: true, data });
};

export const getSchoolExams = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const query = examsQuerySchema.parse(req.query);
  const data = await listSchoolExams({
    schoolId,
    academicYearId: query.academicYearId || null,
  });
  res.status(200).json({ success: true, data });
};

export const listHomeworkSubmissions = async (req, res) => {
  const { schoolId, homeworkId } = homeworkParamSchema.parse(req.params);
  const studentId = req.query.studentId ? Number(req.query.studentId) : null;
  const data = await getHomeworkSubmissions({
    schoolId,
    homeworkId,
    studentId,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};

export const postHomeworkSubmission = async (req, res) => {
  const { schoolId, homeworkId } = homeworkParamSchema.parse(req.params);
  const body = submitHomeworkSchema.parse(req.body);
  const data = await submitHomeworkWork({
    schoolId,
    homeworkId,
    ...body,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(201).json({ success: true, data });
};

export const patchGradeHomeworkSubmission = async (req, res) => {
  const { schoolId, homeworkId, submissionId } = homeworkGradeParamSchema.parse(req.params);
  const body = gradeHomeworkSchema.parse(req.body);
  const data = await reviewHomeworkSubmission({
    schoolId,
    homeworkId,
    submissionId,
    ...body,
    actorUserId: req.user.id,
  });
  res.status(200).json({ success: true, data });
};

export const getClassTests = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const query = classTestsQuerySchema.parse(req.query);
  const data = await listClassTests({
    schoolId,
    ...query,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};

export const postClassTest = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createClassTestSchema.parse(req.body);
  const data = await addClassTest({
    schoolId,
    ...body,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(201).json({ success: true, data });
};

export const postClassTestScores = async (req, res) => {
  const { schoolId, testId } = classTestParamSchema.parse(req.params);
  const body = classTestBulkScoresSchema.parse(req.body);
  const data = await submitClassTestScores({
    schoolId,
    testId,
    entries: body.entries,
    actorUserId: req.user.id,
  });
  res.status(200).json({ success: true, data });
};

export const getProjects = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const query = projectsQuerySchema.parse(req.query);
  const data = await listProjects({
    schoolId,
    ...query,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};

export const postProject = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createProjectSchema.parse(req.body);
  const data = await addProject({
    schoolId,
    ...body,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(201).json({ success: true, data });
};

export const postProjectSubmission = async (req, res) => {
  const { schoolId, projectId } = projectParamSchema.parse(req.params);
  const body = submitProjectSchema.parse(req.body);
  const data = await submitProjectWork({
    schoolId,
    projectId,
    ...body,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(201).json({ success: true, data });
};

export const getStudentPerformanceEndpoint = async (req, res) => {
  const { schoolId, studentId } = studentPerfParamSchema.parse(req.params);
  const data = await getStudentPerformance({
    schoolId,
    studentId,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};
