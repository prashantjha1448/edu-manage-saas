import {
  assignClassSubjectSchema,
  bulkMarksSchema,
  createEventSchema,
  createExamSchema,
  createHomeworkSchema,
  createTimetableSlotSchema,
  eventsQuerySchema,
  examParamSchema,
  examResultParamSchema,
  homeworkQuerySchema,
  publishExamSchema,
  schoolParamSchema,
  timetableQuerySchema,
} from './academics.schema.js';
import {
  addExam,
  addSchoolEvent,
  addTimetableSlot,
  assignClassSubject,
  getClassHomework,
  getSectionTimetable,
  getStudentExamResult,
  listSchoolEvents,
  postHomework,
  setExamPublished,
  submitBulkMarks,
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
