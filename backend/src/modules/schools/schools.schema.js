import { z } from 'zod';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const yearParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  yearId: z.coerce.number().int().positive(),
});

export const classParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  classId: z.coerce.number().int().positive(),
});

export const registerSchoolSchema = z
  .object({
    schoolName: z.string().trim().min(2).max(150),
    schoolCode: z.string().trim().min(2).max(20),
    schoolEmail: z.string().trim().email().optional(),
    schoolPhone: z.string().trim().min(10).max(20).optional(),
    adminName: z.string().trim().min(2).max(100),
    adminEmail: z.string().trim().email().optional(),
    adminPhone: z.string().trim().min(10).max(20).optional(),
    adminPassword: z.string().min(8, 'Password must be at least 8 characters'),
  })
  .refine((d) => Boolean(d.adminEmail || d.adminPhone), {
    message: 'Either adminEmail or adminPhone is required',
  });

export const createAcademicYearSchema = z.object({
  name: z.string().trim().min(4).max(20),
  startDate: dateString,
  endDate: dateString,
  isCurrent: z.boolean().optional(),
});

export const createClassSchema = z.object({
  name: z.string().trim().min(1).max(50),
  displayOrder: z.number().int().min(0).optional(),
  allowStudentLogin: z.boolean().optional(),
});

export const updateClassSchema = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    displayOrder: z.number().int().min(0).optional(),
    allowStudentLogin: z.boolean().optional(),
  })
  .refine(
    (d) => d.name !== undefined || d.displayOrder !== undefined || d.allowStudentLogin !== undefined,
    { message: 'At least one field must be provided' }
  );

export const createSectionSchema = z.object({
  name: z.string().trim().min(1).max(10),
  capacity: z.number().int().positive().nullable().optional(),
});

export const createSubjectSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(20).optional(),
});
