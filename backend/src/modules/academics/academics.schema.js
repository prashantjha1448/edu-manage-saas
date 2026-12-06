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

export const classSubjectsQuerySchema = z.object({
  academicYearId: z.coerce.number().int().positive().optional(),
  classId: z.coerce.number().int().positive().optional(),
  mine: z.enum(['true', 'false']).optional(),
});

export const examsQuerySchema = z.object({
  academicYearId: z.coerce.number().int().positive().optional(),
});

export const homeworkParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  homeworkId: z.coerce.number().int().positive(),
});

export const homeworkGradeParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  homeworkId: z.coerce.number().int().positive(),
  submissionId: z.coerce.number().int().positive(),
});

export const submitHomeworkSchema = z
  .object({
    studentId: z.coerce.number().int().positive().optional(),
    submissionText: z.string().trim().max(2000).optional(),
    attachmentUrl: z.string().url().optional(),
    attachmentPublicId: z.string().trim().max(255).optional(),
  })
  .refine((d) => Boolean((d.submissionText && d.submissionText.trim()) || d.attachmentUrl), {
    message: 'Either submissionText or attachmentUrl is required',
  });

export const gradeHomeworkSchema = z.object({
  marksObtained: z.number().min(0).nullable().optional(),
  teacherFeedback: z.string().trim().max(500).optional(),
  status: z.enum(['graded', 'resubmit_requested']).default('graded'),
});

export const classTestsQuerySchema = z.object({
  classId: z.coerce.number().int().positive().optional(),
  sectionId: z.coerce.number().int().positive().optional(),
  studentId: z.coerce.number().int().positive().optional(),
});

export const createClassTestSchema = z.object({
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive().nullable().optional(),
  subjectId: z.number().int().positive(),
  title: z.string().trim().min(2).max(150),
  topic: z.string().trim().max(200).optional(),
  testDate: dateString,
  maxMarks: z.number().positive(),
  isPublished: z.boolean().default(true),
});

export const classTestParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  testId: z.coerce.number().int().positive(),
});

export const classTestBulkScoresSchema = z.object({
  entries: z
    .array(
      z.object({
        studentId: z.number().int().positive(),
        marksObtained: z.number().min(0).nullable().optional(),
        isAbsent: z.boolean().default(false),
        remarks: z.string().trim().max(255).optional(),
      })
    )
    .min(1),
});

export const projectsQuerySchema = z.object({
  classId: z.coerce.number().int().positive().optional(),
  sectionId: z.coerce.number().int().positive().optional(),
  studentId: z.coerce.number().int().positive().optional(),
});

export const createProjectSchema = z.object({
  academicYearId: z.number().int().positive(),
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive().nullable().optional(),
  subjectId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().min(3),
  assignmentMode: z.enum(['individual', 'group']).default('individual'),
  startDate: dateString.optional(),
  dueDate: dateString,
  maxMarks: z.number().positive().nullable().optional(),
});

export const projectParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  projectId: z.coerce.number().int().positive(),
});

export const submitProjectSchema = z
  .object({
    studentId: z.coerce.number().int().positive().optional(),
    submissionText: z.string().trim().max(2000).optional(),
    externalUrl: z.string().url().optional(),
  })
  .refine((d) => Boolean((d.submissionText && d.submissionText.trim()) || d.externalUrl), {
    message: 'Either submissionText or externalUrl is required',
  });

export const studentPerfParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  studentId: z.coerce.number().int().positive(),
});
