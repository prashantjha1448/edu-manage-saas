import { z } from 'zod';

const paginationQuery = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  page: z.coerce.number().int().min(1).default(1),
};

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const studentParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  studentId: z.coerce.number().int().positive(),
});

export const teacherParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  teacherId: z.coerce.number().int().positive(),
});

export const staffParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  staffId: z.coerce.number().int().positive(),
});

export const memberParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  userId: z.coerce.number().int().positive(),
});

export const applicationsQuerySchema = z.object({
  ...paginationQuery,
  status: z.enum(['pending', 'verified', 'approved', 'rejected']).optional(),
  applicantType: z.enum(['student', 'teacher', 'staff']).optional(),
});

export const studentsQuerySchema = z.object({
  ...paginationQuery,
  status: z.enum(['active', 'transferred', 'graduated', 'dropped']).optional(),
  search: z.string().trim().max(100).optional(),
  classId: z.coerce.number().int().positive().optional(),
  sectionId: z.coerce.number().int().positive().optional(),
});

export const updateStudentSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(),
    status: z.enum(['active', 'transferred', 'graduated', 'dropped']).optional(),
  })
  .refine((d) => d.fullName !== undefined || d.status !== undefined, {
    message: 'At least one field is required',
  });

export const teachersQuerySchema = z.object({
  ...paginationQuery,
  status: z.enum(['active', 'on_leave', 'resigned']).optional(),
});

export const updateTeacherSchema = z
  .object({
    qualification: z.string().trim().max(100).optional(),
    specialization: z.string().trim().max(100).optional(),
    status: z.enum(['active', 'on_leave', 'resigned']).optional(),
  })
  .refine(
    (d) =>
      d.qualification !== undefined || d.specialization !== undefined || d.status !== undefined,
    { message: 'At least one field is required' }
  );

export const staffQuerySchema = z.object({
  ...paginationQuery,
  staffType: z.enum(['guard', 'driver', 'clerk', 'peon', 'other']).optional(),
  status: z.enum(['active', 'on_leave', 'resigned']).optional(),
});

export const updateStaffSchema = z
  .object({
    phone: z.string().trim().min(10).max(20).optional(),
    licenseNumber: z.string().trim().max(50).optional(),
    status: z.enum(['active', 'on_leave', 'resigned']).optional(),
  })
  .refine(
    (d) => d.phone !== undefined || d.licenseNumber !== undefined || d.status !== undefined,
    { message: 'At least one field is required' }
  );

export const manageRoleSchema = z.object({
  role: z.enum(['admin', 'teacher', 'student', 'parent', 'guard', 'driver']),
  isActive: z.boolean(),
});

export const auditLogsQuerySchema = z.object({
  ...paginationQuery,
  action: z.string().trim().max(60).optional(),
  severity: z.enum(['info', 'warning', 'critical']).optional(),
  entityType: z.string().trim().max(50).optional(),
  actorUserId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().max(120).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const auditLogParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  logId: z.coerce.number().int().positive(),
});

export const dashboardQuerySchema = z.object({
  academicYearId: z.coerce.number().int().positive().optional(),
  classId: z.coerce.number().int().positive().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
