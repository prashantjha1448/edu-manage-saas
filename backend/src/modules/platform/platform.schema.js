import { z } from 'zod';

const isoDateTime = z.string().datetime({ offset: true });

const optionalNullableEmail = z
  .union([z.string().trim().email().max(150), z.literal('')])
  .optional()
  .transform((v) => (v === '' ? null : v));

const optionalNullableString = (maxLen) =>
  z
    .union([z.string().trim().max(maxLen), z.literal('')])
    .optional()
    .transform((v) => (v === '' ? null : v));

export const platformLoginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const platformEmailOtpSchema = z.object({
  mfaToken: z.string().min(1, 'MFA challenge token is required'),
});

export const platformVerify2faSchema = z
  .object({
    mfaToken: z.string().min(1, 'MFA challenge token is required'),
    totpCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'TOTP code must be 6 digits')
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
  verificationStatus: z
    .enum(['lead', 'verifying', 'verified', 'agreement_signed', 'active', 'rejected', 'suspended'])
    .optional(),
  search: z.string().trim().max(120).optional(),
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
  adminDesignation: z.string().trim().min(2).max(80).default('Principal / School Admin'),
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
    adminEmail: z.string().trim().email(),
    adminPhone: z.string().trim().min(10).max(20).optional(),
    adminDesignation: z.string().trim().min(2).max(80).default('Principal / School Admin'),
    planCode: z.string().trim().min(2).max(40).default('starter'),
    startsAt: isoDateTime.optional(),
    endsAt: isoDateTime.optional(),
  });

export const createSchoolAdminSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: optionalNullableString(20),
  designation: z.string().trim().min(2).max(80).default('School Administrator'),
  isPrimaryAdmin: z.boolean().default(false),
});

export const inviteParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  invitationId: z.coerce.number().int().positive(),
});

export const adminUserParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  userId: z.coerce.number().int().positive(),
});

export const revokeInviteSchema = z.object({
  reason: z.string().trim().min(3).max(500).default('Revoked by platform administrator'),
});

export const transferPrimaryAdminSchema = z.object({
  toUserId: z.coerce.number().int().positive(),
  revokePreviousAdminSessions: z.boolean().default(true),
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters').max(500),
});

export const recoverAdmin2faSchema = z.object({
  verificationMethod: z.string().trim().min(3).max(80),
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters').max(500),
});

export const upsertLicenseSchema = z.object({
  planCode: z.string().trim().min(2).max(40).default('starter'),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  graceEndsAt: isoDateTime.nullable().optional(),
  status: z
    .enum(['pending', 'active', 'grace', 'limited', 'suspended', 'expired', 'locked'])
    .default('active'),
  maxStudents: z.coerce.number().int().positive().max(200000).optional(),
  maxTeachers: z.coerce.number().int().positive().max(50000).optional(),
  maxAdmins: z.coerce.number().int().positive().max(200).optional(),
  maxStorageMb: z.coerce.number().int().positive().max(10000000).optional(),
  billingCycle: z.enum(['monthly', 'quarterly', 'annual', 'custom']).optional(),
  customPricePaise: z.coerce.number().int().min(0).max(1000000000).nullable().optional(),
  paymentStatus: z.enum(['paid', 'pending', 'overdue', 'refunded']).optional(),
  featureFlags: z.record(z.string(), z.boolean()).optional(),
  statusReason: z.string().trim().max(500).nullable().optional(),
});

export const updateLicenseStatusSchema = z.object({
  status: z.enum(['pending', 'active', 'grace', 'limited', 'suspended', 'expired', 'locked']),
  endsAt: isoDateTime.optional(),
  graceEndsAt: isoDateTime.nullable().optional(),
  maxStudents: z.coerce.number().int().positive().max(200000).optional(),
  maxTeachers: z.coerce.number().int().positive().max(50000).optional(),
  maxAdmins: z.coerce.number().int().positive().max(200).optional(),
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
  email: optionalNullableEmail,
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
  udiseCode: optionalNullableString(32),
  affiliationNumber: optionalNullableString(64),
  addressLine: optionalNullableString(500),
  pinCode: optionalNullableString(16),
  registrationType: z
    .union([z.enum(['trust', 'society', 'company', 'other']), z.literal('')])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  registrationName: optionalNullableString(180),
  registrationNumber: optionalNullableString(80),
  panNumber: optionalNullableString(20),
  gstin: optionalNullableString(20),
  websiteUrl: optionalNullableString(255),
  estimatedStudents: z.coerce.number().int().min(0).max(200000).nullable().optional(),
  estimatedTeachers: z.coerce.number().int().min(0).max(50000).nullable().optional(),
  secondaryContactName: optionalNullableString(120),
  secondaryContactEmail: optionalNullableEmail,
  secondaryContactPhone: optionalNullableString(20),
  authorizedPersonName: optionalNullableString(120),
  authorizedPersonDesignation: optionalNullableString(80),
  authorizedPersonPhone: optionalNullableString(20),
  authorizedPersonEmail: optionalNullableEmail,
  billingContactName: optionalNullableString(120),
  billingContactEmail: optionalNullableEmail,
  billingContactPhone: optionalNullableString(20),
  reason: z.string().trim().min(3, 'Audit reason must be at least 3 characters').max(500),
});

export const CHECK_TYPES = [
  'udise',
  'board_affiliation',
  'phone_callback',
  'email_verification',
  'authorization_letter',
  'agreement',
];

export const PRIVATE_DOCUMENT_TYPES = [
  'registration_cert',
  'affiliation_cert',
  'authorization_letter',
  'agreement',
];

export const createApplicationSchema = z.object({
  schoolName: z.string().trim().min(2).max(150),
  schoolCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]+$/, 'School code may only contain A-Z, 0-9, and hyphens')
    .min(2)
    .max(32),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(80)
    .optional(),
  udiseCode: optionalNullableString(32),
  board: z.string().trim().min(2).max(60),
  affiliationNumber: optionalNullableString(64),
  addressLine: z.string().trim().min(4).max(500),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  pinCode: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z -]{4,16}$/, 'Valid PIN code is required'),
  contactPhone: z.string().trim().min(10).max(20),
  contactEmail: z.string().trim().email().max(150),
  contactName: z.string().trim().min(2).max(120).optional(),
  contactDesignation: z.string().trim().min(2).max(80).default('Principal / Authorized Signatory'),
  registrationType: z.enum(['trust', 'society', 'company', 'other']),
  registrationName: z.string().trim().min(2).max(180),
  registrationNumber: z.string().trim().min(2).max(80),
  panNumber: optionalNullableString(20),
  studentCountEstimate: z.coerce.number().int().positive().max(200000),
  estimatedTeachers: z.coerce.number().int().min(1).max(50000),
  gstin: optionalNullableString(20),
  websiteUrl: optionalNullableString(255),
  preferredDomain: optionalNullableString(150),
  secondaryContactName: optionalNullableString(120),
  secondaryContactEmail: optionalNullableEmail,
  secondaryContactPhone: optionalNullableString(20),
  assignedReviewerId: z.coerce.number().int().positive().nullable().optional(),
  message: optionalNullableString(1500),
});

export const updateApplicationSchema = z.object({
  schoolName: z.string().trim().min(2).max(150).optional(),
  schoolCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]+$/)
    .min(2)
    .max(32)
    .optional(),
  preferredSlug: optionalNullableString(80),
  udiseCode: optionalNullableString(32),
  board: z.string().trim().min(2).max(60).optional(),
  affiliationNumber: optionalNullableString(64),
  addressLine: optionalNullableString(500),
  city: z.string().trim().min(2).max(80).optional(),
  state: z.string().trim().min(2).max(80).optional(),
  pinCode: optionalNullableString(16),
  contactPhone: optionalNullableString(20),
  contactEmail: optionalNullableEmail,
  contactName: optionalNullableString(120),
  contactDesignation: optionalNullableString(80),
  registrationType: z
    .union([z.enum(['trust', 'society', 'company', 'other']), z.literal('')])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  registrationName: optionalNullableString(180),
  registrationNumber: optionalNullableString(80),
  panNumber: optionalNullableString(20),
  studentCountEstimate: z.coerce.number().int().min(1).max(200000).nullable().optional(),
  estimatedTeachers: z.coerce.number().int().min(1).max(50000).nullable().optional(),
  gstin: optionalNullableString(20),
  websiteUrl: optionalNullableString(255),
  preferredDomain: optionalNullableString(150),
  secondaryContactName: optionalNullableString(120),
  secondaryContactEmail: optionalNullableEmail,
  secondaryContactPhone: optionalNullableString(20),
  authorizedPersonName: optionalNullableString(120),
  authorizedPersonDesignation: optionalNullableString(80),
  authorizedPersonPhone: optionalNullableString(20),
  authorizedPersonEmail: optionalNullableEmail,
  billingContactName: optionalNullableString(120),
  billingContactEmail: optionalNullableEmail,
  billingContactPhone: optionalNullableString(20),
  assignedReviewerId: z.coerce.number().int().positive().nullable().optional(),
  reason: optionalNullableString(500),
});

export const applicationCheckParamSchema = z.object({
  inquiryId: z.coerce.number().int().positive(),
  checkType: z.enum(['udise', 'board_affiliation', 'phone_callback', 'email_verification', 'authorization_letter', 'agreement']),
});

export const schoolCheckParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  checkType: z.enum(['udise', 'board_affiliation', 'phone_callback', 'email_verification', 'authorization_letter', 'agreement']),
});

export const updateVerificationCheckSchema = z.object({
  status: z.enum(['pending', 'in_review', 'verified', 'failed', 'not_applicable']),
  notes: optionalNullableString(1000),
});

export const updateVerificationStatusSchema = z.object({
  verificationStatus: z.enum([
    'lead',
    'verifying',
    'verified',
    'agreement_signed',
    'rejected',
    'suspended',
  ]),
  reason: optionalNullableString(1000),
  notes: optionalNullableString(1000),
});

export const documentParamSchema = z.object({
  documentId: z.coerce.number().int().positive(),
});

export const documentUploadSignatureSchema = z
  .object({
    inquiryId: z.coerce.number().int().positive().optional(),
    schoolId: z.coerce.number().int().positive().optional(),
    documentType: z.enum([
      'registration_cert',
      'affiliation_cert',
      'authorization_letter',
      'agreement',
    ]),
  })
  .refine((d) => Boolean(d.inquiryId || d.schoolId), {
    message: 'Either inquiryId or schoolId is required',
  });

export const documentUploadQuerySchema = z
  .object({
    inquiryId: z.coerce.number().int().positive().optional(),
    schoolId: z.coerce.number().int().positive().optional(),
    documentType: z.enum([
      'registration_cert',
      'affiliation_cert',
      'authorization_letter',
      'agreement',
    ]),
    filename: z.string().trim().min(1).max(255).optional(),
  })
  .refine((d) => Boolean(d.inquiryId || d.schoolId), {
    message: 'Either inquiryId or schoolId is required',
  });

export const registerPrivateDocumentSchema = z
  .object({
    inquiryId: z.coerce.number().int().positive().optional(),
    schoolId: z.coerce.number().int().positive().optional(),
    documentType: z.enum([
      'registration_cert',
      'affiliation_cert',
      'authorization_letter',
      'agreement',
    ]),
    storageKey: z
      .string()
      .trim()
      .min(3)
      .max(500)
      .refine((v) => !/^https?:\/\//i.test(v), 'Public document URLs are not allowed'),
    resourceType: z.enum(['image', 'raw', 'video']).default('raw'),
    originalFilename: z.string().trim().min(1).max(255),
    mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']),
    fileSizeBytes: z.coerce.number().int().positive().max(10 * 1024 * 1024),
  })
  .refine((d) => Boolean(d.inquiryId || d.schoolId), {
    message: 'Either inquiryId or schoolId is required',
  });

export const reviewDocumentSchema = z.object({
  reviewStatus: z.enum(['pending', 'approved', 'rejected']),
  reviewNotes: optionalNullableString(1000),
});

export const documentFileQuerySchema = z.object({
  exp: z.coerce.number().int().positive(),
  sig: z.string().trim().min(32).max(128),
});

export const completeApplicationSchema = z.object({
  schoolCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]+$/, 'School code may only contain A-Z, 0-9, and hyphens')
    .min(2)
    .max(32)
    .optional(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(80)
    .optional(),
  customDomain: optionalNullableString(150),
  planCode: z.string().trim().min(2).max(40).default('starter'),
  startsAt: isoDateTime.optional(),
  endsAt: isoDateTime.optional(),
  maxStudents: z.coerce.number().int().positive().max(200000).optional(),
  maxTeachers: z.coerce.number().int().positive().max(50000).optional(),
  maxAdmins: z.coerce.number().int().positive().max(100).optional(),
  maxStorageMb: z.coerce.number().int().positive().max(10000000).optional(),
  featureFlags: z.record(z.string(), z.boolean()).optional(),
  billingCycle: z.enum(['monthly', 'quarterly', 'annual', 'custom']).default('annual'),
  pricePaise: z.coerce.number().int().min(0).max(1000000000).optional(),
  customPricePaise: z.coerce.number().int().min(0).max(1000000000).nullable().optional(),
  paymentStatus: z.enum(['paid', 'pending', 'overdue']).default('pending'),
  adminName: z.string().trim().min(2).max(120),
  adminEmail: z.string().trim().email().max(150),
  adminPhone: optionalNullableString(20),
  adminDesignation: z.string().trim().min(2).max(80).default('Principal / School Admin'),
  primaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#0071e3'),
  reason: z.string().trim().min(3).max(500).default('Verified onboarding completion'),
});

export const planParamSchema = z.object({
  planId: z.coerce.number().int().positive(),
});

export const createPlanSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]+$/, 'Plan code may only contain lowercase letters, numbers, - and _')
    .min(2)
    .max(40),
  name: z.string().trim().min(2).max(100),
  description: optionalNullableString(500),
  pricePaise: z.coerce.number().int().min(0).max(1000000000),
  billingCycle: z.enum(['monthly', 'quarterly', 'annual', 'custom']).default('annual'),
  defaultMaxStudents: z.coerce.number().int().positive().max(200000),
  maxTeachers: z.coerce.number().int().positive().max(50000),
  maxAdmins: z.coerce.number().int().positive().max(200),
  defaultMaxStorageMb: z.coerce.number().int().positive().max(10000000),
  features: z.record(z.string(), z.boolean()).default({}),
  extraLimits: z.record(z.string(), z.unknown()).default({}),
  isActive: z.boolean().default(true),
});

export const updatePlanSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: optionalNullableString(500),
  pricePaise: z.coerce.number().int().min(0).max(1000000000).optional(),
  billingCycle: z.enum(['monthly', 'quarterly', 'annual', 'custom']).optional(),
  defaultMaxStudents: z.coerce.number().int().positive().max(200000).optional(),
  maxTeachers: z.coerce.number().int().positive().max(50000).optional(),
  maxAdmins: z.coerce.number().int().positive().max(200).optional(),
  defaultMaxStorageMb: z.coerce.number().int().positive().max(10000000).optional(),
  features: z.record(z.string(), z.boolean()).optional(),
  extraLimits: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().optional(),
  reason: z.string().trim().min(3, 'Audit reason must be at least 3 characters').max(500),
});

export const upsertModuleSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]+$/, 'Module code may only contain lowercase letters, numbers, and underscores')
    .min(2)
    .max(50),
  name: z.string().trim().min(2).max(100),
  description: optionalNullableString(500),
  category: z
    .enum(['core', 'academic', 'finance', 'operations', 'analytics', 'enterprise'])
    .default('core'),
  availabilityStatus: z
    .enum(['ga', 'beta', 'scheduled', 'deprecated', 'disabled'])
    .default('ga'),
  releaseAt: isoDateTime.nullable().optional(),
  dependsOn: optionalNullableString(50),
  isActive: z.boolean().default(true),
  reason: optionalNullableString(500),
});

export const schoolModuleParamSchema = z.object({
  schoolId: z.coerce.number().int().positive(),
  moduleCode: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]+$/),
});

export const schoolModuleOverrideSchema = z.object({
  isEnabled: z.boolean(),
  reason: z.string().trim().min(3, 'Audit reason must be at least 3 characters').max(500),
});

export const licenseLifecycleSchema = z.object({
  action: z.enum([
    'activated',
    'renewed',
    'extended',
    'upgraded',
    'downgraded',
    'limits_updated',
    'suspended',
    'reactivated',
    'custom_pricing',
    'payment_status_updated',
  ]),
  planCode: z.string().trim().min(2).max(40).optional(),
  startsAt: isoDateTime.optional(),
  endsAt: isoDateTime.optional(),
  graceEndsAt: isoDateTime.nullable().optional(),
  extendDays: z.coerce.number().int().positive().max(3650).optional(),
  status: z
    .enum(['pending', 'active', 'grace', 'limited', 'suspended', 'expired', 'locked'])
    .optional(),
  maxStudents: z.coerce.number().int().positive().max(200000).optional(),
  maxTeachers: z.coerce.number().int().positive().max(50000).optional(),
  maxAdmins: z.coerce.number().int().positive().max(200).optional(),
  maxStorageMb: z.coerce.number().int().positive().max(10000000).optional(),
  billingCycle: z.enum(['monthly', 'quarterly', 'annual', 'custom']).optional(),
  customPricePaise: z.coerce.number().int().min(0).max(1000000000).nullable().optional(),
  paymentStatus: z.enum(['paid', 'pending', 'overdue', 'refunded']).optional(),
  reason: z.string().trim().min(3, 'Audit reason must be at least 3 characters').max(500),
});

export const purchaseParamSchema = z.object({
  purchaseId: z.coerce.number().int().positive(),
});

export const issueRefundSchema = z.object({
  refundAmountPaise: z.coerce.number().int().positive(),
  refundReference: z.string().trim().min(2).max(120),
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters').max(500),
});

export const ticketMessageSchema = z.object({
  message: z.string().trim().min(2, 'Reply message must be at least 2 characters').max(4000),
  isInternalNote: z.boolean().default(false),
});

export const staffParamSchema = z.object({
  adminId: z.coerce.number().int().positive(),
});

export const createPlatformStaffSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(150),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
  role: z.enum([
    'owner',
    'super_admin',
    'verification_manager',
    'billing_manager',
    'support_manager',
    'technical_admin',
  ]),
});

export const updatePlatformStaffSchema = z.object({
  role: z
    .enum([
      'owner',
      'super_admin',
      'verification_manager',
      'billing_manager',
      'support_manager',
      'technical_admin',
    ])
    .optional(),
  isActive: z.boolean().optional(),
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters').max(500),
});

export const resetStaff2faSchema = z.object({
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters').max(500),
});

export const announcementParamSchema = z.object({
  announcementId: z.coerce.number().int().positive(),
});

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(180),
  body: z.string().trim().min(5).max(5000),
  severity: z.enum(['info', 'warning', 'maintenance', 'release']).default('info'),
  targetScope: z.enum(['all_schools', 'active_schools', 'specific_schools']).default('all_schools'),
  targetSchoolIds: z.array(z.coerce.number().int().positive()).default([]),
  startsAt: isoDateTime.optional(),
  endsAt: isoDateTime.nullable().optional(),
  isPublished: z.boolean().default(true),
});

export const updateAnnouncementSchema = z.object({
  isPublished: z.boolean().optional(),
  severity: z.enum(['info', 'warning', 'maintenance', 'release']).optional(),
  endsAt: isoDateTime.nullable().optional(),
  reason: z.string().trim().min(3, 'Audit reason must be at least 3 characters').max(500),
});

export const securityAuditQuerySchema = z.object({
  schoolId: z.coerce.number().int().positive().optional(),
  action: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const updatePlatformSettingsSchema = z.object({
  platformLegalName: z.string().trim().min(2).max(180).optional(),
  platformGstin: optionalNullableString(20),
  platformState: z.string().trim().min(2).max(80).optional(),
  supportEmail: z.string().trim().email().max(150).optional(),
  emailFromName: z.string().trim().min(2).max(120).optional(),
  emailFromAddress: z.string().trim().email().max(150).optional(),
  otpExpiryMinutes: z.coerce.number().int().min(2).max(60).optional(),
  passwordMinLength: z.coerce.number().int().min(8).max(32).optional(),
  sessionAccessTtlMinutes: z.coerce.number().int().min(5).max(120).optional(),
  sessionRefreshTtlDays: z.coerce.number().int().min(1).max(90).optional(),
  auditRetentionDays: z.coerce.number().int().min(30).max(3650).optional(),
  errorRetentionDays: z.coerce.number().int().min(7).max(365).optional(),
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: optionalNullableString(1000),
  releaseFlags: z.record(z.boolean()).optional(),
  reason: z.string().trim().min(3, 'Audit reason must be at least 3 characters').max(500),
});
