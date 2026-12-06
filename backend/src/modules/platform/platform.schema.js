import { z } from 'zod';

export const createInquirySchema = z.object({
  schoolName: z.string().trim().min(2).max(150),
  board: z.string().trim().min(2).max(60).default('CBSE'),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  studentCountEstimate: z.coerce.number().int().positive().max(100000).nullable().optional(),
  contactName: z.string().trim().min(2).max(120),
  contactDesignation: z.string().trim().min(2).max(80).default('Principal / Director'),
  contactEmail: z.string().trim().email().max(150),
  contactPhone: z.string().trim().min(10).max(20),
  preferredSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens')
    .max(80)
    .optional()
    .or(z.literal('')),
  preferredDomain: z.string().trim().toLowerCase().max(150).optional().or(z.literal('')),
  message: z.string().trim().max(1500).optional(),
});

export const inquiryParamSchema = z.object({
  inquiryId: z.coerce.number().int().positive(),
});

export const listInquiriesQuerySchema = z.object({
  status: z.enum(['pending', 'contacted', 'provisioned', 'rejected']).optional(),
});

export const updateInquiryStatusSchema = z.object({
  status: z.enum(['pending', 'contacted', 'rejected']),
  reviewNotes: z.string().trim().max(1000).optional(),
});

export const provisionInquirySchema = z.object({
  schoolCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]+$/, 'School code may only contain A-Z, 0-9, and hyphens')
    .min(2)
    .max(20),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(80),
  customDomain: z
    .union([z.string().trim().toLowerCase().max(150), z.literal('')])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  adminName: z.string().trim().min(2).max(120).optional(),
  adminEmail: z.string().trim().email().optional(),
  adminPhone: z.string().trim().min(10).max(20).optional(),
  adminPassword: z.string().min(8, 'Temporary password must be at least 8 characters').max(72),
  primaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#1d4ed8'),
  reviewNotes: z.string().trim().max(1000).optional(),
});
