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
  getExamResult,
  getTimetable,
  listClassHomework,
  toggleExamPublish,
  upsertExamMarks,
} from './academics.controller.js';

const router = Router({ mergeParams: true });

router.use(authenticate, requireSchoolRole(), requireActiveLicense, requireFeature('academics'));

// Class <-> Subject <-> Teacher mappings
router.post('/class-subjects', requireSchoolRole('admin'), createClassSubject);

// Timetables
router.post('/timetables', requireSchoolRole('admin'), createTimetableSlot);
router.get('/timetables', requireSchoolRole(), getTimetable);

// Exams & Marks
router.post('/exams', requireSchoolRole('admin'), createSchoolExam);
router.patch('/exams/:examId/publish', requireSchoolRole('admin'), toggleExamPublish);
router.post('/exams/:examId/marks/bulk', requireSchoolRole('admin', 'teacher'), upsertExamMarks);
router.get(
  '/exams/:examId/results/:studentId',
  requireSchoolRole('admin', 'teacher', 'parent', 'student'),
  getExamResult
);

// Homework
router.post('/homework', requireSchoolRole('admin', 'teacher'), createClassHomework);
router.get('/homework', requireSchoolRole(), listClassHomework);

// Vacations & Events Calendar
router.post('/events', requireSchoolRole('admin'), createCalendarEvent);
router.get('/events', requireSchoolRole(), getCalendarEvents);

export default router;
