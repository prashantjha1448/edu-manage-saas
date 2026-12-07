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
  isActive: z.boolean().optional(),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
});

export const updateClassSchema = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    displayOrder: z.number().int().min(0).optional(),
    allowStudentLogin: z.boolean().optional(),
    isActive: z.boolean().optional(),
    academicYearId: z.coerce.number().int().positive().nullable().optional(),
  })
  .refine(
    (d) =>
      d.name !== undefined ||
      d.displayOrder !== undefined ||
      d.allowStudentLogin !== undefined ||
      d.isActive !== undefined ||
      d.academicYearId !== undefined,
    { message: 'At least one field must be provided' }
  );

export const createSectionSchema = z.object({
  name: z.string().trim().min(1).max(50),
  capacity: z.number().int().positive().nullable().optional(),
  displayOrder: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export const listStructureQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  academicYearId: z.coerce.number().int().positive().optional(),
});

export const createSubjectSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(20).optional(),
});

const optionalHexColor = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code like #1d4ed8')
  .optional();

const optionalUrlOrEmpty = z
  .union([z.string().trim().url().max(500), z.literal('')])
  .optional()
  .transform((v) => (v === '' ? null : v));

export const resolveSchoolQuerySchema = z
  .object({
    domain: z.string().trim().min(1).max(150).optional(),
    slug: z.string().trim().min(1).max(80).optional(),
    code: z.string().trim().min(1).max(20).optional(),
  })
  .refine((d) => Boolean(d.domain || d.slug || d.code), {
    message: 'domain, slug, or code is required',
  });

export const updateSchoolBrandingSchema = z.object({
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
  tagline: z.string().trim().max(200).nullable().optional(),
  board: z.string().trim().max(60).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  address: z.string().trim().max(500).nullable().optional(),
  logoUrl: optionalUrlOrEmpty,
  primaryColor: optionalHexColor,
  accentColor: optionalHexColor,
  heroHeading: z.string().trim().max(200).nullable().optional(),
  heroSubheading: z.string().trim().max(600).nullable().optional(),
  heroImageUrl: optionalUrlOrEmpty,
  promoVideoUrl: optionalUrlOrEmpty,
  aboutHeading: z.string().trim().max(160).nullable().optional(),
  aboutText: z.string().trim().max(2000).nullable().optional(),
  principalMessage: z.string().trim().max(1000).nullable().optional(),
  highlights: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(80),
        value: z.string().trim().min(1).max(60),
        caption: z.string().trim().max(160).optional(),
      })
    )
    .max(6)
    .optional(),
  galleryUrls: z.array(z.string().trim().url().max(500)).max(8).optional(),
});
