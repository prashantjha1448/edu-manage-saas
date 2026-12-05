import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const studentAttendanceParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  studentId: z.coerce.number().int().positive(),
});

export const bulkStudentAttendanceSchema = z.object({
  attendanceDate: dateString,
  classId: z.number().int().positive(),
  sectionId: z.number().int().positive().nullable().optional(),
  records: z
    .array(
      z.object({
        studentId: z.number().int().positive(),
        status: z.enum(['present', 'absent', 'late', 'half_day', 'excused']),
        remarks: z.string().trim().max(300).optional(),
      })
    )
    .min(1, 'At least one student attendance record is required'),
});

export const classSheetQuerySchema = z.object({
  date: dateString,
  classId: z.coerce.number().int().positive(),
  sectionId: z.coerce.number().int().positive().optional(),
});

export const studentHistoryQuerySchema = z.object({
  from: dateString,
  to: dateString,
});

export const markEmployeeAttendanceSchema = z.object({
  employeeType: z.enum(['teacher', 'staff']),
  employeeId: z.number().int().positive(),
  attendanceDate: dateString,
  status: z.enum(['present', 'absent', 'late', 'half_day', 'on_leave']),
  checkInAt: z.string().datetime().nullable().optional(),
  checkOutAt: z.string().datetime().nullable().optional(),
  remarks: z.string().trim().max(300).optional(),
});

export const employeeAttendanceQuerySchema = z.object({
  date: dateString,
  employeeType: z.enum(['teacher', 'staff']).optional(),
});
