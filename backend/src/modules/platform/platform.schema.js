import { z } from 'zod';

const isoDateTime = z.string().datetime({ offset: true });

export const platformLoginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const platformVerify2faSchema = z.object({
  mfaToken: z.string().min(1, 'MFA challenge token is required'),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'TOTP code must be 6 digits'),
});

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

export const schoolParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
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
  planCode: z.string().trim().min(2).max(40).default('starter'),
  reviewNotes: z.string().trim().max(1000).optional(),
});

export const createPlatformSchoolSchema = z
  .object({
    schoolName: z.string().trim().min(2).max(150),
    schoolCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]+$/)
      .min(2)
      .max(20),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+$/)
      .min(2)
      .max(80),
    board: z.string().trim().min(2).max(60).default('CBSE'),
    city: z.string().trim().min(2).max(80).default('India'),
    state: z.string().trim().min(2).max(80).default('India'),
    customDomain: z
      .union([z.string().trim().toLowerCase().max(150), z.literal('')])
      .optional()
      .transform((v) => (v === '' ? null : v)),
    adminName: z.string().trim().min(2).max(120),
    adminEmail: z.string().trim().email().optional(),
    adminPhone: z.string().trim().min(10).max(20).optional(),
    adminPassword: z.string().min(8).max(72),
    planCode: z.string().trim().min(2).max(40).default('starter'),
    startsAt: isoDateTime.optional(),
    endsAt: isoDateTime.optional(),
  })
  .refine((d) => Boolean(d.adminEmail || d.adminPhone), {
    message: 'Either adminEmail or adminPhone is required',
  });

export const createSchoolAdminSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().optional(),
    phone: z.string().trim().min(10).max(20).optional(),
    password: z.string().min(8).max(72),
  })
  .refine((d) => Boolean(d.email || d.phone), {
    message: 'Either email or phone is required',
  });

export const upsertLicenseSchema = z.object({
  planCode: z.string().trim().min(2).max(40).default('starter'),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  graceEndsAt: isoDateTime.nullable().optional(),
  status: z.enum(['active', 'grace', 'expired', 'locked', 'limited']).default('active'),
  maxStudents: z.coerce.number().int().positive().max(200000).optional(),
  maxStorageMb: z.coerce.number().int().positive().max(10000000).optional(),
  featureFlags: z.record(z.string(), z.boolean()).optional(),
  statusReason: z.string().trim().max(500).nullable().optional(),
});

export const updateLicenseStatusSchema = z.object({
  status: z.enum(['active', 'grace', 'expired', 'locked', 'limited']),
  endsAt: isoDateTime.optional(),
  graceEndsAt: isoDateTime.nullable().optional(),
  maxStudents: z.coerce.number().int().positive().max(200000).optional(),
  maxStorageMb: z.coerce.number().int().positive().max(10000000).optional(),
  statusReason: z.string().trim().max(500).nullable().optional(),
});

export const supportViewQuerySchema = z.object({
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters').max(500),
});

export const listErrorsQuerySchema = z.object({
  schoolId: z.coerce.number().int().positive().optional(),
  statusCode: z.coerce.number().int().min(400).max(599).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const updateAccountManagerSchema = z.object({
  accountManagerAdminId: z.coerce.number().int().positive().nullable().optional(),
  accountManagerName: z.string().trim().min(2).max(120),
  accountManagerEmail: z
    .union([z.string().trim().email().max(150), z.literal('')])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  accountManagerPhone: z
    .union([z.string().trim().min(7).max(30), z.literal('')])
    .optional()
    .transform((v) => (v === '' ? null : v)),
});

export const recordPurchaseSchema = z.object({
  planCode: z.string().trim().min(2).max(40).optional(),
  invoiceNumber: z.string().trim().min(3).max(64).optional(),
  amountPaise: z.coerce.number().int().min(0).max(1000000000),
  paymentMode: z.enum(['upi', 'card', 'cash', 'bank_transfer']),
  paymentStatus: z.enum(['paid', 'pending', 'failed', 'refunded']).default('paid'),
  paymentReference: z.string().trim().max(120).optional(),
  billingPeriodStart: isoDateTime.optional(),
  billingPeriodEnd: isoDateTime.optional(),
  paidAt: isoDateTime.optional(),
  nextDueAt: isoDateTime.nullable().optional(),
  nextDueAmountPaise: z.coerce.number().int().min(0).max(1000000000).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const listPurchasesQuerySchema = z.object({
  schoolId: z.coerce.number().int().positive().optional(),
  paymentMode: z.enum(['upi', 'card', 'cash', 'bank_transfer']).optional(),
  paymentStatus: z.enum(['paid', 'pending', 'failed', 'refunded']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const ticketParamSchema = z.object({
  ticketId: z.coerce.number().int().positive(),
});

export const createTicketSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  raisedByName: z.string().trim().min(2).max(120),
  raisedByContact: z.string().trim().max(150).optional(),
  category: z.enum(['bug', 'billing', 'feature', 'access', 'other']).default('bug'),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  subject: z.string().trim().min(4).max(200),
  description: z.string().trim().min(5).max(3000),
});

export const schoolCreateTicketSchema = createTicketSchema.omit({
  schoolId: true,
  raisedByName: true,
  raisedByContact: true,
});

export const listTicketsQuerySchema = z.object({
  schoolId: z.coerce.number().int().positive().optional(),
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const updateTicketSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  assignedToPlatformAdminId: z.coerce.number().int().positive().nullable().optional(),
  resolutionNotes: z.string().trim().max(2000).nullable().optional(),
});

export const globalSearchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Search query is required').max(120),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

export const updatePlatformSchoolSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  email: z
    .union([z.string().trim().email().max(150), z.literal('')])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  phone: z
    .union([z.string().trim().min(7).max(20), z.literal('')])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(80)
    .optional(),
  customDomain: z
    .union([z.string().trim().toLowerCase().max(150), z.literal('')])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  board: z.string().trim().min(2).max(60).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  state: z.string().trim().min(2).max(80).optional(),
  reason: z.string().trim().min(3, 'Audit reason must be at least 3 characters').max(500),
});
