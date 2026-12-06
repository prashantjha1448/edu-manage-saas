import { Router } from 'express';
import { authenticate, requireSchoolRole } from '../../middlewares/auth.middleware.js';
import { requireActiveLicense, requireFeature } from '../../middlewares/license.middleware.js';
import {
  createCalendarEvent,
  createClassHomework,
  createClassSubject,
  createSchoolExam,
  createTimetableSlot,
  getCalendarEvents,
  getClassSubjects,
  getClassTests,
  getExamResult,
  getMyTeacherTimetable,
  getProjects,
  getSchoolExams,
  getStudentPerformanceEndpoint,
  getTimetable,
  listClassHomework,
  listHomeworkSubmissions,
  patchGradeHomeworkSubmission,
  postClassTest,
  postClassTestScores,
  postHomeworkSubmission,
  postProject,
  postProjectSubmission,
  toggleExamPublish,
  upsertExamMarks,
} from './academics.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, requireSchoolRole(), requireActiveLicense, requireFeature('academics'));

// Class <-> Subject <-> Teacher mappings
router.post('/class-subjects', requireSchoolRole('admin'), createClassSubject);
router.get('/class-subjects', requireSchoolRole(), getClassSubjects);

// Timetables
router.post('/timetables', requireSchoolRole('admin'), createTimetableSlot);
router.get('/timetables', requireSchoolRole(), getTimetable);
router.get('/timetables/me', requireSchoolRole('teacher', 'admin'), getMyTeacherTimetable);

// Exams & Marks
router.post('/exams', requireSchoolRole('admin'), createSchoolExam);
router.get('/exams', requireSchoolRole(), getSchoolExams);
router.patch('/exams/:examId/publish', requireSchoolRole('admin'), toggleExamPublish);
router.post('/exams/:examId/marks/bulk', requireSchoolRole('admin', 'teacher'), upsertExamMarks);
router.get(
  '/exams/:examId/results/:studentId',
  requireSchoolRole('admin', 'teacher', 'parent', 'student'),
  getExamResult
);

// Homework & Submissions
router.post('/homework', requireSchoolRole('admin', 'teacher'), createClassHomework);
router.get('/homework', requireSchoolRole(), listClassHomework);
router.get('/homework/:homeworkId/submissions', requireSchoolRole('admin', 'teacher', 'parent', 'student'), listHomeworkSubmissions);
router.post('/homework/:homeworkId/submissions', requireSchoolRole('parent', 'student', 'admin'), postHomeworkSubmission);
router.patch('/homework/:homeworkId/submissions/:submissionId/grade', requireSchoolRole('admin', 'teacher'), patchGradeHomeworkSubmission);

// Class Tests & Student Performance
router.get('/class-tests', requireSchoolRole(), getClassTests);
router.post('/class-tests', requireSchoolRole('admin', 'teacher'), postClassTest);
router.post('/class-tests/:testId/scores', requireSchoolRole('admin', 'teacher'), postClassTestScores);
router.get('/students/:studentId/performance', requireSchoolRole('admin', 'teacher', 'parent', 'student'), getStudentPerformanceEndpoint);

// Projects
router.get('/projects', requireSchoolRole(), getProjects);
router.post('/projects', requireSchoolRole('admin', 'teacher'), postProject);
router.post('/projects/:projectId/submit', requireSchoolRole('parent', 'student', 'admin'), postProjectSubmission);

// Vacations & Events Calendar
router.post('/events', requireSchoolRole('admin'), createCalendarEvent);
router.get('/events', requireSchoolRole(), getCalendarEvents);

export default router;
