import { z } from 'zod';

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
});

export const onboardingParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  applicationId: z.coerce.number().int().positive(),
});

export const submitApplicationSchema = z
  .object({
    applicantType: z.enum(['student', 'teacher', 'staff']),
    applicantName: z.string().trim().min(2, 'Applicant name is required'),
    contactPhone: z.string().trim().min(10).optional(),
    contactEmail: z.string().trim().email().optional(),
    payload: z.record(z.string(), z.unknown()).default({}),
  })
  .refine((data) => Boolean(data.contactPhone || data.contactEmail), {
    message: 'Either contactPhone or contactEmail is required',
  });

export const verifyOtpSchema = z.object({
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
});

export const verifyDocsSchema = z.object({
  docsVerified: z.boolean(),
});

export const rejectApplicationSchema = z.object({
  rejectionReason: z.string().trim().min(3, 'Rejection reason is required'),
});

export const resubmitApplicationSchema = z.object({
  payload: z.record(z.string(), z.unknown()).default({}),
});
