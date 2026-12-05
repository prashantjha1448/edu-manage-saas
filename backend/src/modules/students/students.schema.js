import { z } from 'zod';

export const studentParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  studentId: z.coerce.number().int().positive(),
});

export const promoteStudentSchema = z.object({
  targetAcademicYearId: z.number().int().positive(),
  targetClassId: z.number().int().positive(),
  targetSectionId: z.number().int().positive().nullable().optional(),
  rollNumber: z.number().int().positive().nullable().optional(),
  outcomeStatus: z.enum(['promoted', 'repeated']).default('promoted'),
});

export const requestStudentOtpSchema = z.object({
  phone: z.string().trim().min(10, 'Valid phone number is required'),
});

export const activateStudentLoginSchema = z.object({
  phone: z.string().trim().min(10, 'Valid phone number is required'),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});
