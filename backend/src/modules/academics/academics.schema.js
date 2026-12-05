import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');
const timeString = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Time must be HH:MM or HH:MM:SS');

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const examParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  examId: z.coerce.number().int().positive(),
});

export const examResultParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  examId: z.coerce.number().int().positive(),
  studentId: z.coerce.number().int().positive(),
});

export const assignClassSubjectSchema = z.object({
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive().nullable().optional(),
  subjectId: z.number().int().positive(),
  teacherId: z.number().int().positive().nullable().optional(),
});

export const createTimetableSlotSchema = z.object({
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive(),
  subjectId: z.number().int().positive(),
  teacherId: z.number().int().positive(),
  dayOfWeek: z.number().int().min(1).max(7),
  periodNumber: z.number().int().min(1).max(12),
  startTime: timeString,
  endTime: timeString,
});

export const timetableQuerySchema = z.object({
  academicYearId: z.coerce.number().int().positive(),
  sectionId: z.coerce.number().int().positive(),
});

export const createExamSchema = z.object({
  academicYearId: z.number().int().positive(),
  name: z.string().trim().min(2).max(100),
  examType: z.enum(['unit_test', 'midterm', 'final', 'practical', 'other']),
  startDate: dateString,
  endDate: dateString,
});

export const publishExamSchema = z.object({
  isPublished: z.boolean(),
});

export const bulkMarksSchema = z.object({
  classId: z.number().int().positive(),
  subjectId: z.number().int().positive(),
  maxMarks: z.number().positive(),
  entries: z
    .array(
      z.object({
        studentId: z.number().int().positive(),
        marksObtained: z.number().min(0).nullable().optional(),
        isAbsent: z.boolean().default(false),
        remarks: z.string().trim().max(255).optional(),
      })
    )
    .min(1, 'At least one student marks entry is required'),
});

export const createHomeworkSchema = z.object({
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive().nullable().optional(),
  subjectId: z.number().int().positive(),
  teacherId: z.number().int().positive().optional(),
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().min(2),
  attachmentUrl: z.string().url().nullable().optional(),
  dueDate: dateString,
});

export const homeworkQuerySchema = z.object({
  classId: z.coerce.number().int().positive(),
  sectionId: z.coerce.number().int().positive().optional(),
});

export const createEventSchema = z.object({
  academicYearId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(2).max(150),
  eventType: z.enum(['holiday', 'vacation', 'exam', 'event', 'ptm']),
  startDate: dateString,
  endDate: dateString,
  description: z.string().trim().optional(),
});

export const eventsQuerySchema = z.object({
  from: dateString.optional(),
  to: dateString.optional(),
});
