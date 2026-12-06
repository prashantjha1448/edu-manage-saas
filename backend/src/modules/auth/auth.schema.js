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

export const adminEmailOtpSchema = z.object({
  mfaToken: z.string().min(1, 'MFA challenge token is required'),
});

export const adminVerify2faSchema = z
  .object({
    mfaToken: z.string().min(1, 'MFA challenge token is required'),
    totpCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'TOTP verification code must be 6 digits')
      .optional(),
    emailOtp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Email OTP code must be 6 digits')
      .optional(),
  })
  .refine((d) => Boolean(d.totpCode || d.emailOtp), {
    message: 'Either totpCode or emailOtp is required',
  });

export const acceptAdminInviteSchema = z
  .object({
    token: z.string().trim().min(32, 'Valid invitation token is required').max(256),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(72, 'Password cannot exceed 72 characters'),
    confirmPassword: z.string().min(8),
    totpCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'TOTP authenticator code must be 6 digits'),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Password confirmation does not match',
    path: ['confirmPassword'],
  });

export const requestPasswordResetSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
});

export const confirmPasswordResetSchema = z.object({
  token: z.string().trim().min(32, 'Valid reset token is required').max(256),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(72),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'TOTP code must be 6 digits')
    .optional(),
});

export const deletionRequestSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  confirmationText: z
    .string()
    .trim()
    .refine((v) => v.toUpperCase() === 'DELETE', 'Type DELETE to confirm'),
});
