import { z } from 'zod';

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Identifier is required'),
  password: z.string().min(1, 'Password is required'),
  schoolCode: z.string().trim().min(1).optional(),
});

export const mobileVerify2faSchema = z.object({
  mfaToken: z.string().min(1, 'MFA challenge token is required'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
});
