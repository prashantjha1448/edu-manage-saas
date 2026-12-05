import { z } from 'zod';

export const transferParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  transferId: z.coerce.number().int().positive(),
});

export const initiateTransferSchema = z.object({
  sourceSchoolCode: z.string().trim().min(1, 'Source school code is required'),
  scholarNumber: z.string().trim().min(1, 'Scholar number is required'),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DOB must be YYYY-MM-DD'),
});

export const consentTransferSchema = z.object({
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  consentAccepted: z.literal(true, {
    error: 'Explicit consent must be true',
  }),
});

export const importTransferSchema = z.object({
  contactPhone: z.string().trim().min(10).optional(),
  contactEmail: z.string().trim().email().optional(),
  extraFields: z.record(z.string(), z.unknown()).optional(),
});
