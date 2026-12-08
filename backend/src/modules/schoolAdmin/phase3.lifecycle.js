import crypto from 'crypto';
import bcrypt from 'bcrypt';
import express, { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { normalizeEmail, normalizePhone } from '../../utils/identifier.js';
import {
  ALLOWED_ADMISSION_DOCUMENT_TYPES,
  assertAllowedPrivateDocument,
  createPrivateDocumentUploadSignature,
  createShortLivedPrivateDocumentUrl,
  saveLocalPrivateDocumentBuffer,
} from '../../utils/cloudinary.js';
import { createRateLimiter } from '../../utils/rateLimiter.js';
import { issueOtp, verifyOtpBeforeConsume, consumeVerifiedOtp } from '../otp/otp.service.js';
import { assertSchoolSeatLimitTx, requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import {
  assertClassAndSectionInSchool,
  assertInSchool,
  paginatedResponse,
  parseListQuery,
  writeAdminAudit,
} from './shared.js';
import {
  ensureAdmissionDefaultsTx,
  evaluateApplicationChecklist,
  formatSequenceNumber,
  generateNextCertificateNumberTx,
  generateNextScholarAndEnrollmentNumbersTx,
} from './admissions.service.js';
import { buildCertificatePdfBuffer } from '../../utils/pdfCertificate.js';

const router = Router({ mergeParams: true });
router.use(
  requireFeature('admissions'),
  requireAnyPermission(
    'admissions.view',
    'admissions.create',
    'admissions.edit',
    'admissions.documents.verify',
    'admissions.approve',
    'admissions.reject',
    'admissions.transfer',
    'certificates.issue',
    'admissions.manage'
  )
);

const docUploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  prefix: 'rl:adm-doc-upload',
  keyScope: 'tenant-user',
  message: 'Too many document upload requests. Please slow down.',
});

const enquirySchema = z.object({
  studentName: z.string().trim().min(2).max(120),
  parentName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(10),
  email: z.string().trim().email().optional().or(z.literal('')),
  academicYearId: z.coerce.number().int().positive().nullable().optional(),
  desiredClassId: z.coerce.number().int().positive().nullable().optional(),
  source: z.string().trim().max(40).default('walk_in'),
  status: z.enum(['new', 'contacted', 'visited', 'converted', 'lost']).default('new'),
  notes: z.string().trim().max(1000).nullable().optional(),
});

const documentPolicySchema = z.object({
  documentCode: z.enum(ALLOWED_ADMISSION_DOCUMENT_TYPES),
  documentName: z.string().trim().min(2).max(120),
  requirementLevel: z.enum(['required', 'conditional', 'school_policy', 'optional']),
  board: z.string().trim().min(2).max(40).default('ALL'),
  admissionType: z.enum(['all', 'fresh', 'transfer', 'mid_term', 'cbse_class10_transfer']).default('all'),
  minClassOrder: z.coerce.number().int().nullable().optional(),
  maxClassOrder: z.coerce.number().int().nullable().optional(),
  conditionNotes: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().default(true),
});

const officeApplicationSchema = z.object({
  applicantName: z.string().trim().min(2).max(100),
  contactPhone: z.string().trim().min(10),
  contactEmail: z.string().trim().email().optional().or(z.literal('')),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  gender: z.enum(['male', 'female', 'other']).default('other'),
  academicYearId: z.coerce.number().int().positive(),
  classId: z.coerce.number().int().positive(),
  sectionId: z.coerce.number().int().positive().nullable().optional(),
  board: z.string().trim().min(2).max(40).default('CBSE'),
  admissionType: z.enum(['fresh', 'transfer', 'mid_term', 'cbse_class10_transfer']).default('fresh'),
  bloodGroup: z.string().trim().max(12).optional().nullable(),
  nationality: z.string().trim().max(60).optional().default('Indian'),
  parentName: z.string().trim().min(2).optional(),
  fatherName: z.string().trim().max(120).optional().nullable(),
  motherName: z.string().trim().max(120).optional().nullable(),
  guardianName: z.string().trim().max(120).optional().nullable(),
  fatherPhone: z.string().trim().max(20).optional().nullable(),
  motherPhone: z.string().trim().max(20).optional().nullable(),
  occupation: z.string().trim().max(80).optional().nullable(),
  emergencyContact: z.string().trim().max(30).optional().nullable(),
  parentRelationship: z.enum(['father', 'mother', 'guardian']).default('guardian'),
  address: z.string().trim().max(500).optional(),
  previousSchool: z.string().trim().max(160).optional(),
  previousBoard: z.string().trim().max(60).optional().nullable(),
  previousClass: z.string().trim().max(60).optional(),
  lastSession: z.string().trim().max(30).optional().nullable(),
  previousResult: z.string().trim().max(120).optional().nullable(),
  tcNumber: z.string().trim().max(60).optional().nullable(),
  tcDate: z.string().trim().max(20).optional().nullable(),
  transferReason: z.string().trim().max(300).optional().nullable(),
  ageDeclarationConfirmed: z.boolean().optional().default(false),
  ageDeclarationReason: z.string().trim().max(400).optional().nullable(),
  accuracyConfirmed: z.boolean().optional().default(false),
  declarationAccepted: z.boolean().optional().default(false),
  cbseClass10Checks: z.record(z.any()).optional(),
  photoPublicId: z.string().max(500).optional().nullable(),
  photoUrl: z.string().max(500).optional().nullable(),
  enableStudentLogin: z.boolean().default(false),
  studentEmail: z.string().trim().email().optional().or(z.literal('')),
  studentPhone: z.string().trim().optional().or(z.literal('')),
  stepCompleted: z.coerce.number().int().min(1).max(5).default(1),
  docsVerified: z.boolean().default(false),
  approvalChecklist: z.record(z.any()).optional(),
});

const patchApplicationSchema = officeApplicationSchema.partial();

const verifyDocSchema = z.object({
  verificationStatus: z.enum(['uploaded', 'verified', 'rejected', 'reupload_requested']),
  originalSeen: z.boolean().default(false),
  verificationNotes: z.string().trim().max(500).optional().nullable(),
  rejectReason: z.string().trim().max(400).optional().nullable(),
});

const approveApplicationSchema = z.object({
  academicYearId: z.coerce.number().int().positive().optional(),
  classId: z.coerce.number().int().positive().optional(),
  sectionId: z.coerce.number().int().positive().optional(),
  scholarNumber: z.string().trim().min(2).max(40).optional(),
  approvalChecklist: z.record(z.any()).optional(),
  enableStudentLogin: z.boolean().optional(),
});

const promoteSchema = z.object({
  studentIds: z.array(z.coerce.number().int().positive()).min(1).max(200),
  toAcademicYearId: z.coerce.number().int().positive(),
  toClassId: z.coerce.number().int().positive(),
  toSectionId: z.coerce.number().int().positive(),
});

const certificateSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  certificateType: z.enum(['tc', 'migration', 'character', 'bonafide', 'study']),
  reason: z.string().trim().max(500).optional().default('Academic record issuance'),
  conduct: z.string().trim().max(60).default('Good'),
  remarks: z.string().trim().max(500).nullable().optional(),
  isAlumni: z.boolean().default(false),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  metadata: z.record(z.any()).optional(),
});

const issueTcSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  reason: z.string().trim().min(3).max(500),
  conduct: z.string().trim().max(60).default('Good'),
  remarks: z.string().trim().max(500).nullable().optional(),
  isAlumni: z.boolean().default(false),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const CERT_PREFIX = {
  tc: null, // uses school_settings.tc_prefix
  migration: 'MIG',
  character: 'CHR',
  bonafide: 'BON',
  study: 'STD',
};

const upsertParentLinkTx = async (client, { schoolId, studentId, parentName, parentPhone, parentEmail, relationship = 'guardian' }) => {
  const cleanPhone = parentPhone ? normalizePhone(parentPhone) : null;
  const cleanEmail = parentEmail ? normalizeEmail(parentEmail) : null;
  if (!cleanPhone && !cleanEmail) return null;

  let parentUser = (
    await client.query(
      `SELECT * FROM users
       WHERE ($1::text IS NOT NULL AND phone = $1)
          OR ($2::text IS NOT NULL AND LOWER(email) = $2)
       LIMIT 1`,
      [cleanPhone, cleanEmail]
    )
  ).rows[0];

  if (!parentUser) {
    const tempPass = `Chh@${crypto.randomBytes(4).toString('hex')}`;
    const hash = await bcrypt.hash(tempPass, 10);
    parentUser = (
      await client.query(
        `INSERT INTO users (name, email, phone, password_hash, is_active, account_status, onboarding_status, primary_school_id, must_change_password)
         VALUES ($1, $2, $3, $4, TRUE, 'active', 'active', $5, TRUE) RETURNING *`,
        [parentName || 'Parent', cleanEmail, cleanPhone, hash, schoolId]
      )
    ).rows[0];
  }

  await client.query(
    `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
     VALUES ($1, $2, 'parent', TRUE)
     ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
    [parentUser.id, schoolId]
  );

  const parentRow = (
    await client.query(
      `INSERT INTO parents (user_id) VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING *`,
      [parentUser.id]
    )
  ).rows[0];

  await client.query(
    `INSERT INTO parent_student_relationships (parent_id, student_id, relationship, is_primary_contact, can_pickup)
     VALUES ($1, $2, $3, TRUE, TRUE)
     ON CONFLICT (parent_id, student_id) DO UPDATE SET relationship = EXCLUDED.relationship`,
    [parentRow.id, studentId, relationship || 'guardian']
  );

  return parentRow;
};

// ── Document Policies ──
router.get('/document-policies', requireAnyPermission('admissions.view', 'admissions.manage', 'settings.view'), async (req, res) => {
  await ensureAdmissionDefaultsTx(req.schoolId);
  const { rows: policies } = await pool.query(
    `SELECT * FROM admission_document_policies WHERE school_id = $1 ORDER BY board ASC, admission_type ASC, document_name ASC`,
    [req.schoolId]
  );

  if (req.query.board || req.query.admissionType || req.query.classId) {
    let classOrder = null;
    if (req.query.classId) {
      const clsRes = await pool.query(
        `SELECT display_order FROM classes WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [Number(req.query.classId), req.schoolId]
      );
      classOrder = clsRes.rows[0]?.display_order || null;
    }
    const evaluated = evaluateApplicationChecklist({
      policies,
      docs: [],
      board: String(req.query.board || 'CBSE'),
      admissionType: String(req.query.admissionType || 'fresh'),
      classOrder,
    });
    return res.json({ success: true, data: { policies, evaluated } });
  }

  res.json({ success: true, data: { policies } });
});

router.put('/document-policies', requireAnyPermission('admissions.manage', 'settings.manage'), async (req, res) => {
  const body = documentPolicySchema.parse(req.body);
  await ensureAdmissionDefaultsTx(req.schoolId);

  const existingPolicyRes = await pool.query(
    `SELECT id, is_statutory FROM admission_document_policies
     WHERE school_id = $1 AND document_code = $2 AND board = UPPER($3) AND admission_type = $4
     LIMIT 1`,
    [req.schoolId, body.documentCode, body.board === 'ALL' ? 'ALL' : body.board.toUpperCase(), body.admissionType]
  );
  if (
    existingPolicyRes.rows[0]?.is_statutory &&
    (body.requirementLevel === 'optional' || body.isActive === false)
  ) {
    throw new ApiError(400, 'Statutory requirement cannot be weakened to optional or disabled by school policy');
  }

  const { rows } = await pool.query(
    `INSERT INTO admission_document_policies
       (school_id, document_code, document_name, requirement_level, board, admission_type,
        min_class_order, max_class_order, condition_notes, is_active, updated_at)
     VALUES ($1, $2, $3, $4, UPPER($5), $6, $7, $8, $9, $10, NOW())
     ON CONFLICT (school_id, document_code, board, admission_type) DO UPDATE
       SET document_name = EXCLUDED.document_name,
           requirement_level = EXCLUDED.requirement_level,
           min_class_order = EXCLUDED.min_class_order,
           max_class_order = EXCLUDED.max_class_order,
           condition_notes = EXCLUDED.condition_notes,
           is_active = EXCLUDED.is_active,
           updated_at = NOW()
     RETURNING *`,
    [
      req.schoolId,
      body.documentCode,
      body.documentName,
      body.requirementLevel,
      body.board === 'ALL' ? 'ALL' : body.board.toUpperCase(),
      body.admissionType,
      body.minClassOrder ?? null,
      body.maxClassOrder ?? null,
      body.conditionNotes ?? null,
      body.isActive,
    ]
  );

  await writeAdminAudit({
    req,
    entityType: 'admission_document_policy',
    entityId: rows[0].id,
    action: 'upsert_document_policy',
    summary: `Updated policy for ${body.documentCode} (${body.requirementLevel}, ${body.board}/${body.admissionType})`,
    metadata: body,
  });

  res.json({ success: true, data: rows[0] });
});

// ── Enquiries ──
router.get('/enquiries', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE e.school_id = $1';
  if (req.query.status) {
    params.push(String(req.query.status));
    where += ` AND e.status = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (e.student_name ILIKE $${params.length} OR e.parent_name ILIKE $${params.length} OR e.phone ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM admission_enquiries e ${where}`, params),
    pool.query(
      `SELECT e.*, c.name AS desired_class_name, ay.name AS academic_year_name
       FROM admission_enquiries e
       LEFT JOIN classes c ON c.id = e.desired_class_id
       LEFT JOIN academic_years ay ON ay.id = e.academic_year_id
       ${where}
       ORDER BY e.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/enquiries', requireAnyPermission('admissions.create', 'admissions.manage'), async (req, res) => {
  const body = enquirySchema.parse(req.body);
  if (body.academicYearId) {
    await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year');
  }
  if (body.desiredClassId) {
    await assertClassAndSectionInSchool({
      schoolId: req.schoolId,
      classId: body.desiredClassId,
      requireActive: true,
    });
  }
  const { rows } = await pool.query(
    `INSERT INTO admission_enquiries
      (school_id, academic_year_id, desired_class_id, student_name, parent_name, phone, email, source, status, notes, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
    [
      req.schoolId,
      body.academicYearId ?? null,
      body.desiredClassId ?? null,
      body.studentName,
      body.parentName,
      normalizePhone(body.phone),
      body.email || null,
      body.source,
      body.status,
      body.notes ?? null,
      req.user.id,
    ]
  );
  await writeAdminAudit({ req, entityType: 'admission_enquiry', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.patch('/enquiries/:enquiryId', requireAnyPermission('admissions.edit', 'admissions.manage'), async (req, res) => {
  const enquiryId = Number(req.params.enquiryId);
  await assertInSchool('admission_enquiries', enquiryId, req.schoolId, 'Enquiry');
  const body = enquirySchema.partial().parse(req.body);
  const { rows } = await pool.query(
    `UPDATE admission_enquiries
     SET status = COALESCE($3, status),
         notes = COALESCE($4, notes),
         desired_class_id = COALESCE($5, desired_class_id),
         updated_at = NOW()
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [enquiryId, req.schoolId, body.status ?? null, body.notes ?? null, body.desiredClassId ?? null]
  );
  await writeAdminAudit({ req, entityType: 'admission_enquiry', entityId: enquiryId, action: 'update', metadata: body });
  res.json({ success: true, data: rows[0] });
});

router.delete('/enquiries/:enquiryId', requireAnyPermission('admissions.manage', 'admissions.reject'), async (req, res) => {
  const enquiryId = Number(req.params.enquiryId);
  await assertInSchool('admission_enquiries', enquiryId, req.schoolId, 'Enquiry');
  await pool.query('DELETE FROM admission_enquiries WHERE id = $1 AND school_id = $2', [enquiryId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'admission_enquiry', entityId: enquiryId, action: 'delete' });
  res.json({ success: true, message: 'Enquiry deleted' });
});

router.post('/enquiries/:enquiryId/convert', requireAnyPermission('admissions.create', 'admissions.manage'), async (req, res) => {
  const enquiryId = Number(req.params.enquiryId);
  const enquiry = await assertInSchool('admission_enquiries', enquiryId, req.schoolId, 'Enquiry');
  if (enquiry.converted_application_id) {
    throw new ApiError(409, 'Enquiry has already been converted into an application');
  }
  const extra = z.object({
    dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    gender: z.enum(['male', 'female', 'other']).default('other'),
    academicYearId: z.coerce.number().int().positive(),
    classId: z.coerce.number().int().positive(),
    sectionId: z.coerce.number().int().positive().nullable().optional(),
    board: z.string().trim().max(40).default('CBSE'),
    admissionType: z.enum(['fresh', 'transfer', 'mid_term', 'cbse_class10_transfer']).default('fresh'),
  }).parse(req.body);

  await assertInSchool('academic_years', extra.academicYearId, req.schoolId, 'Academic year');
  await assertClassAndSectionInSchool({
    schoolId: req.schoolId,
    classId: extra.classId,
    sectionId: extra.sectionId || null,
    requireActive: true,
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const payload = {
      dob: extra.dob,
      gender: extra.gender,
      academicYearId: extra.academicYearId,
      classId: extra.classId,
      sectionId: extra.sectionId || null,
      parentName: enquiry.parent_name,
      board: extra.board,
      admissionType: extra.admissionType,
      fromEnquiryId: enquiryId,
    };
    const appNo = `APP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
    const { rows } = await client.query(
      `INSERT INTO onboarding_applications
        (school_id, applicant_type, applicant_name, contact_phone, contact_email, payload,
         otp_verified, docs_verified, status, application_number, academic_year_id, class_id, section_id, board, admission_type, step_completed)
       VALUES ($1, 'student', $2, $3, $4, $5::jsonb, FALSE, FALSE, 'pending', $6, $7, $8, $9, $10, $11, 1)
       RETURNING *`,
      [
        req.schoolId,
        enquiry.student_name,
        enquiry.phone,
        enquiry.email,
        JSON.stringify(payload),
        appNo,
        extra.academicYearId,
        extra.classId,
        extra.sectionId || null,
        extra.board,
        extra.admissionType,
      ]
    );
    await client.query(
      `UPDATE admission_enquiries SET status = 'converted', converted_application_id = $3, updated_at = NOW()
       WHERE id = $1 AND school_id = $2`,
      [enquiryId, req.schoolId, rows[0].id]
    );
    await writeAdminAudit({ req, entityType: 'admission_enquiry', entityId: enquiryId, action: 'convert_to_application', metadata: { applicationId: rows[0].id } }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      throw new ApiError(409, 'An active admission application for this student & phone already exists in this academic year');
    }
    throw err;
  } finally {
    client.release();
  }
});

// ── Unified 5-Step Admission Applications ──
router.get('/applications', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = `WHERE oa.school_id = $1 AND oa.applicant_type = 'student'`;
  if (req.query.status) {
    params.push(String(req.query.status));
    where += ` AND oa.status = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (oa.applicant_name ILIKE $${params.length} OR COALESCE(oa.contact_phone, '') ILIKE $${params.length} OR COALESCE(oa.application_number, '') ILIKE $${params.length} OR COALESCE(oa.generated_code, '') ILIKE $${params.length})`;
  }

  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM onboarding_applications oa ${where}`, params),
    pool.query(
      `SELECT oa.*,
              COALESCE(oa.academic_year_id, (oa.payload->>'academicYearId')::int) AS resolved_year_id,
              COALESCE(oa.class_id, (oa.payload->>'classId')::int) AS resolved_class_id,
              COALESCE(oa.section_id, (oa.payload->>'sectionId')::int) AS resolved_section_id,
              c.name AS class_name,
              sec.name AS section_name,
              ay.name AS academic_year_name,
              (SELECT COUNT(*)::int FROM admission_documents ad WHERE ad.application_id = oa.id AND ad.school_id = oa.school_id) AS docs_count,
              (SELECT COUNT(*)::int FROM admission_documents ad WHERE ad.application_id = oa.id AND ad.school_id = oa.school_id AND ad.verification_status = 'verified') AS verified_docs_count
       FROM onboarding_applications oa
       LEFT JOIN classes c ON c.id = COALESCE(oa.class_id, (oa.payload->>'classId')::int) AND c.school_id = oa.school_id
       LEFT JOIN sections sec ON sec.id = COALESCE(oa.section_id, (oa.payload->>'sectionId')::int) AND sec.school_id = oa.school_id
       LEFT JOIN academic_years ay ON ay.id = COALESCE(oa.academic_year_id, (oa.payload->>'academicYearId')::int) AND ay.school_id = oa.school_id
       ${where}
       ORDER BY oa.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);

  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.get('/applications/:appId', async (req, res) => {
  const appId = Number(req.params.appId);
  const appRow = await assertInSchool('onboarding_applications', appId, req.schoolId, 'Application');
  await ensureAdmissionDefaultsTx(req.schoolId);

  const [{ rows: docs }, { rows: policies }, clsRes] = await Promise.all([
    pool.query(
      `SELECT ad.id, ad.application_id, ad.document_code, ad.document_label, ad.requirement_level,
              ad.storage_provider, ad.public_id, ad.resource_type, ad.original_filename,
              ad.mime_type, ad.file_size_bytes, ad.verification_status, ad.original_seen,
              ad.verification_notes, ad.reject_reason, ad.verified_by, ad.verified_at, ad.created_at,
              u.name AS verified_by_name
       FROM admission_documents ad
       LEFT JOIN users u ON u.id = ad.verified_by
       WHERE ad.application_id = $1 AND ad.school_id = $2
       ORDER BY ad.created_at DESC`,
      [appId, req.schoolId]
    ),
    pool.query(`SELECT * FROM admission_document_policies WHERE school_id = $1`, [req.schoolId]),
    appRow.class_id
      ? pool.query(`SELECT display_order FROM classes WHERE id = $1 AND school_id = $2`, [appRow.class_id, req.schoolId])
      : Promise.resolve({ rows: [] }),
  ]);

  const checklistEvaluation = evaluateApplicationChecklist({
    policies,
    docs,
    board: appRow.board || appRow.payload?.board || 'CBSE',
    admissionType: appRow.admission_type || appRow.payload?.admissionType || 'fresh',
    classOrder: clsRes.rows[0]?.display_order || null,
  });

  res.json({
    success: true,
    data: {
      application: appRow,
      documents: docs,
      checklistEvaluation,
    },
  });
});

router.post('/applications', requireAnyPermission('admissions.create', 'admissions.manage'), async (req, res) => {
  const body = officeApplicationSchema.parse(req.body);
  const normPhone = normalizePhone(body.contactPhone);
  await ensureAdmissionDefaultsTx(req.schoolId);

  await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year');
  const { cls } = await assertClassAndSectionInSchool({
    schoolId: req.schoolId,
    classId: body.classId,
    sectionId: body.sectionId || null,
    requireActive: true,
  });

  // Duplicate check (also guarded by partial unique index)
  const dup = await pool.query(
    `SELECT id, application_number, status
     FROM onboarding_applications
     WHERE school_id = $1
       AND applicant_type = 'student'
       AND LOWER(applicant_name) = LOWER($2)
       AND contact_phone = $3
       AND academic_year_id = $4
       AND status IN ('pending', 'verified', 'approved')
     LIMIT 1`,
    [req.schoolId, body.applicantName, normPhone, body.academicYearId]
  );
  if (dup.rows[0]) {
    throw new ApiError(409, 'A duplicate active admission application already exists for this student, phone, and academic year');
  }

  const appNo = `APP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
  try {
    const { rows } = await pool.query(
      `INSERT INTO onboarding_applications
        (school_id, applicant_type, applicant_name, contact_phone, contact_email, payload,
         otp_verified, docs_verified, status, application_number, academic_year_id, class_id, section_id,
         board, admission_type, step_completed, approval_checklist)
       VALUES ($1, 'student', $2, $3, $4, $5::jsonb, FALSE, $6, $7, $8, $9, $10, $11, UPPER($12), $13, $14, $15::jsonb)
       RETURNING *`,
      [
        req.schoolId,
        body.applicantName,
        normPhone,
        body.contactEmail || null,
        JSON.stringify(body),
        body.docsVerified,
        body.docsVerified ? 'verified' : 'pending', // Missing TC/Birth Cert NEVER auto-rejects
        appNo,
        body.academicYearId,
        body.classId,
        body.sectionId ?? null,
        body.board,
        body.admissionType,
        body.stepCompleted,
        JSON.stringify(body.approvalChecklist || {}),
      ]
    );

    const { rows: policies } = await pool.query(
      `SELECT * FROM admission_document_policies WHERE school_id = $1`,
      [req.schoolId]
    );
    const checklistEvaluation = evaluateApplicationChecklist({
      policies,
      docs: [],
      board: body.board,
      admissionType: body.admissionType,
      classOrder: cls.display_order || null,
    });

    await writeAdminAudit({
      req,
      entityType: 'onboarding_application',
      entityId: rows[0].id,
      action: 'create',
      summary: `Created admission application ${appNo} for ${body.applicantName}`,
      metadata: body,
    });
    res.status(201).json({ success: true, data: { application: rows[0], checklistEvaluation } });
  } catch (err) {
    if (err.code === '23505') {
      throw new ApiError(409, 'Duplicate admission application detected');
    }
    throw err;
  }
});

router.patch('/applications/:appId', requireAnyPermission('admissions.edit', 'admissions.create', 'admissions.manage'), async (req, res) => {
  const appId = Number(req.params.appId);
  const existing = await assertInSchool('onboarding_applications', appId, req.schoolId, 'Application');
  if (existing.status === 'approved') {
    throw new ApiError(409, 'Approved application cannot be edited');
  }
  const body = patchApplicationSchema.parse(req.body);
  if (body.academicYearId) {
    await assertInSchool('academic_years', body.academicYearId, req.schoolId, 'Academic year');
  }
  if (body.classId || body.sectionId) {
    await assertClassAndSectionInSchool({
      schoolId: req.schoolId,
      classId: body.classId || existing.class_id || existing.payload?.classId,
      sectionId: body.sectionId !== undefined ? body.sectionId : existing.section_id,
      requireActive: true,
    });
  }

  const nextPayload = { ...(existing.payload || {}), ...body };
  const { rows } = await pool.query(
    `UPDATE onboarding_applications
     SET applicant_name = COALESCE($3, applicant_name),
         contact_phone = COALESCE($4, contact_phone),
         contact_email = CASE WHEN $5::boolean THEN $6 ELSE contact_email END,
         payload = $7::jsonb,
         academic_year_id = COALESCE($8, academic_year_id),
         class_id = COALESCE($9, class_id),
         section_id = CASE WHEN $10::boolean THEN $11 ELSE section_id END,
         board = COALESCE($12, board),
         admission_type = COALESCE($13, admission_type),
         step_completed = GREATEST(step_completed, COALESCE($14, step_completed)),
         approval_checklist = COALESCE($15::jsonb, approval_checklist),
         updated_at = NOW()
     WHERE id = $1 AND school_id = $2
     RETURNING *`,
    [
      appId,
      req.schoolId,
      body.applicantName ?? null,
      body.contactPhone ? normalizePhone(body.contactPhone) : null,
      Object.hasOwn(body, 'contactEmail'),
      body.contactEmail || null,
      JSON.stringify(nextPayload),
      body.academicYearId ?? null,
      body.classId ?? null,
      Object.hasOwn(body, 'sectionId'),
      body.sectionId ?? null,
      body.board ? body.board.toUpperCase() : null,
      body.admissionType ?? null,
      body.stepCompleted ?? null,
      body.approvalChecklist ? JSON.stringify(body.approvalChecklist) : null,
    ]
  );

  await writeAdminAudit({
    req,
    entityType: 'onboarding_application',
    entityId: appId,
    action: 'update',
    metadata: { stepCompleted: rows[0].step_completed },
  });
  res.json({ success: true, data: rows[0] });
});

// Parent contact OTP verification inside Step 2 (with 30s resend cooldown & audit trail)
router.post('/applications/:appId/send-parent-otp', requireAnyPermission('admissions.create', 'admissions.edit', 'admissions.manage'), async (req, res) => {
  const appId = Number(req.params.appId);
  const appRow = await assertInSchool('onboarding_applications', appId, req.schoolId, 'Application');
  const identifier = appRow.contact_email || appRow.contact_phone;
  if (!identifier) {
    throw new ApiError(400, 'Parent phone or email is required on application to send OTP');
  }
  const recentRes = await pool.query(
    `SELECT id, created_at FROM otp_verifications
     WHERE identifier = $1 AND purpose = 'onboarding' AND created_at > NOW() - INTERVAL '30 seconds'
     ORDER BY created_at DESC LIMIT 1`,
    [identifier]
  );
  if (recentRes.rows[0]) {
    throw new ApiError(429, 'Please wait 30 seconds before resending verification OTP');
  }
  const otpResult = await issueOtp({
    identifier,
    purpose: 'onboarding',
    recipientName: appRow.payload?.parentName || appRow.applicant_name,
    deliveryEmail: appRow.contact_email || null,
  });
  await writeAdminAudit({
    req,
    entityType: 'onboarding_application',
    entityId: appId,
    action: 'send_parent_otp',
    summary: `Dispatched parent contact OTP via ${appRow.contact_email ? 'email' : 'phone'}`,
    metadata: { channel: appRow.contact_email ? 'email' : 'phone', identifier },
  });
  res.json({
    success: true,
    data: {
      channel: appRow.contact_email ? 'email' : 'phone',
      identifier,
      expiresInSeconds: otpResult.expiresInSeconds,
      ...(otpResult.devOtp && { devOtp: otpResult.devOtp }),
    },
  });
});

router.post('/applications/:appId/verify-parent-otp', requireAnyPermission('admissions.create', 'admissions.edit', 'admissions.manage'), async (req, res) => {
  const appId = Number(req.params.appId);
  const appRow = await assertInSchool('onboarding_applications', appId, req.schoolId, 'Application');
  const { otp } = z.object({ otp: z.string().trim().min(4).max(10) }).parse(req.body);
  const identifier = appRow.contact_email || appRow.contact_phone;

  const otpId = await verifyOtpBeforeConsume({ identifier, purpose: 'onboarding', otp });
  await consumeVerifiedOtp(otpId);

  const { rows } = await pool.query(
    `UPDATE onboarding_applications
     SET parent_otp_verified = TRUE, otp_verified = TRUE, step_completed = GREATEST(step_completed, 2), updated_at = NOW()
     WHERE id = $1 AND school_id = $2
     RETURNING *`,
    [appId, req.schoolId]
  );
  await writeAdminAudit({
    req,
    entityType: 'onboarding_application',
    entityId: appId,
    action: 'verify_parent_otp',
    summary: `Verified parent contact OTP for ${appRow.applicant_name}`,
  });
  res.json({ success: true, data: rows[0] });
});

// ── Private Admission Documents (public_id only + short-lived signed URLs) ──
router.post('/applications/:appId/documents/sign-upload', docUploadLimiter, requireAnyPermission('admissions.create', 'admissions.edit', 'admissions.manage'), async (req, res) => {
  const appId = Number(req.params.appId);
  await assertInSchool('onboarding_applications', appId, req.schoolId, 'Application');
  const { documentCode } = z.object({ documentCode: z.enum(ALLOWED_ADMISSION_DOCUMENT_TYPES) }).parse(req.body);
  const sig = createPrivateDocumentUploadSignature({
    scopeType: 'admission_application',
    scopeId: appId,
    documentType: documentCode,
  });
  res.json({
    success: true,
    data: {
      ...sig,
      uploadEndpoint:
        sig.mode === 'local_private'
          ? `/schools/${req.schoolId}/admin/erp/lifecycle/applications/${appId}/documents/upload`
          : sig.uploadUrl,
    },
  });
});

router.post(
  '/applications/:appId/documents/upload',
  docUploadLimiter,
  requireAnyPermission('admissions.create', 'admissions.edit', 'admissions.manage'),
  express.raw({ type: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'], limit: '6mb' }),
  async (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      throw new ApiError(403, 'Local disk document uploads are disabled in production; use Cloudinary signed uploads');
    }
    const appId = Number(req.params.appId);
    await assertInSchool('onboarding_applications', appId, req.schoolId, 'Application');
    const documentCode = String(req.headers['x-document-code'] || req.query.documentCode || '').trim();
    const documentLabel = String(req.headers['x-document-label'] || documentCode.replace(/_/g, ' ')).trim();
    const originalFilename = String(req.headers['x-file-name'] || `${documentCode || 'document'}.pdf`);
    const mimeType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();

    const saved = await saveLocalPrivateDocumentBuffer({
      scopeType: 'admission_application',
      scopeId: appId,
      documentType: documentCode,
      originalFilename,
      mimeType,
      buffer: req.body,
    });

    const policyRes = await pool.query(
      `SELECT requirement_level FROM admission_document_policies WHERE school_id = $1 AND document_code = $2 LIMIT 1`,
      [req.schoolId, documentCode]
    );
    const reqLevel = policyRes.rows[0]?.requirement_level || 'optional';

    const { rows } = await pool.query(
      `INSERT INTO admission_documents
        (school_id, application_id, document_code, document_label, requirement_level,
         storage_provider, public_id, resource_type, original_filename, mime_type, file_size_bytes,
         verification_status, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, 'local_private', $6, $7, $8, $9, $10, 'uploaded', $11)
       RETURNING id, application_id, document_code, document_label, requirement_level, storage_provider, public_id, resource_type, original_filename, mime_type, file_size_bytes, verification_status, original_seen, created_at`,
      [
        req.schoolId,
        appId,
        documentCode,
        documentLabel,
        reqLevel,
        saved.storageKey,
        saved.resourceType,
        originalFilename,
        mimeType,
        saved.fileSizeBytes,
        req.user.id,
      ]
    );

    await pool.query(
      `UPDATE onboarding_applications SET step_completed = GREATEST(step_completed, 3), updated_at = NOW() WHERE id = $1`,
      [appId]
    );

    await writeAdminAudit({
      req,
      entityType: 'admission_document',
      entityId: rows[0].id,
      action: 'upload_private_document',
      summary: `Uploaded private document ${documentCode} for application #${appId}`,
      metadata: { applicationId: appId, documentCode, publicId: rows[0].public_id },
    });

    res.status(201).json({ success: true, data: rows[0] });
  }
);

router.post('/applications/:appId/documents/register', requireAnyPermission('admissions.create', 'admissions.edit', 'admissions.manage'), async (req, res) => {
  const appId = Number(req.params.appId);
  await assertInSchool('onboarding_applications', appId, req.schoolId, 'Application');
  const body = z.object({
    documentCode: z.enum(ALLOWED_ADMISSION_DOCUMENT_TYPES),
    documentLabel: z.string().trim().min(2).max(120).optional(),
    publicId: z.string().trim().min(3).max(500),
    resourceType: z.enum(['image', 'raw', 'video']).default('raw'),
    originalFilename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(3).max(80),
    fileSizeBytes: z.coerce.number().int().positive().max(6 * 1024 * 1024),
  }).parse(req.body);

  assertAllowedPrivateDocument({
    scopeType: 'admission_application',
    documentType: body.documentCode,
    originalFilename: body.originalFilename,
  });

  if (/^https?:\/\//i.test(body.publicId)) {
    throw new ApiError(400, 'Public document URLs are prohibited; store private asset public_id only');
  }

  const policyRes = await pool.query(
    `SELECT requirement_level FROM admission_document_policies WHERE school_id = $1 AND document_code = $2 LIMIT 1`,
    [req.schoolId, body.documentCode]
  );

  const { rows } = await pool.query(
    `INSERT INTO admission_documents
      (school_id, application_id, document_code, document_label, requirement_level,
       storage_provider, public_id, resource_type, original_filename, mime_type, file_size_bytes,
       verification_status, uploaded_by)
     VALUES ($1, $2, $3, $4, $5, 'cloudinary_private', $6, $7, $8, $9, $10, 'uploaded', $11)
     RETURNING id, application_id, document_code, document_label, requirement_level, storage_provider, public_id, resource_type, original_filename, mime_type, file_size_bytes, verification_status, original_seen, created_at`,
    [
      req.schoolId,
      appId,
      body.documentCode,
      body.documentLabel || body.documentCode.replace(/_/g, ' '),
      policyRes.rows[0]?.requirement_level || 'optional',
      body.publicId,
      body.resourceType,
      body.originalFilename,
      body.mimeType,
      body.fileSizeBytes,
      req.user.id,
    ]
  );

  await pool.query(
    `UPDATE onboarding_applications SET step_completed = GREATEST(step_completed, 3), updated_at = NOW() WHERE id = $1`,
    [appId]
  );

  res.status(201).json({ success: true, data: rows[0] });
});

router.get('/applications/:appId/documents', async (req, res) => {
  const appId = Number(req.params.appId);
  await assertInSchool('onboarding_applications', appId, req.schoolId, 'Application');
  const { rows } = await pool.query(
    `SELECT id, application_id, document_code, document_label, requirement_level,
            storage_provider, public_id, resource_type, original_filename, mime_type,
            file_size_bytes, verification_status, original_seen, verification_notes, reject_reason, verified_by, verified_at, created_at
     FROM admission_documents
     WHERE application_id = $1 AND school_id = $2
     ORDER BY created_at DESC`,
    [appId, req.schoolId]
  );
  res.json({ success: true, data: rows });
});

router.patch('/documents/:docId/verify', requireAnyPermission('admissions.documents.verify', 'admissions.manage'), async (req, res) => {
  const docId = Number(req.params.docId);
  const doc = await assertInSchool('admission_documents', docId, req.schoolId, 'Admission document');
  const body = verifyDocSchema.parse(req.body);
  if (body.verificationStatus === 'rejected' && !body.rejectReason) {
    throw new ApiError(400, 'Reject reason is required when rejecting a document');
  }

  const { rows } = await pool.query(
    `UPDATE admission_documents
     SET verification_status = $3,
         original_seen = $4,
         verification_notes = $5,
         reject_reason = $6,
         verified_by = $7,
         verified_at = NOW(),
         updated_at = NOW()
     WHERE id = $1 AND school_id = $2
     RETURNING *`,
    [
      docId,
      req.schoolId,
      body.verificationStatus,
      body.originalSeen,
      body.verificationNotes ?? null,
      body.rejectReason ?? null,
      req.user.id,
    ]
  );

  const { rows: appDocs } = await pool.query(
    `SELECT verification_status FROM admission_documents WHERE application_id = $1 AND school_id = $2`,
    [doc.application_id, req.schoolId]
  );
  const hasVerifiedDoc = appDocs.some((d) => d.verification_status === 'verified');
  if (hasVerifiedDoc) {
    await pool.query(
      `UPDATE onboarding_applications SET docs_verified = TRUE, step_completed = GREATEST(step_completed, 4), updated_at = NOW() WHERE id = $1`,
      [doc.application_id]
    );
  }

  await writeAdminAudit({
    req,
    entityType: 'admission_document',
    entityId: docId,
    action: `doc_${body.verificationStatus}`,
    severity: body.verificationStatus === 'rejected' ? 'warning' : 'info',
    summary: `Document ${doc.document_code} marked ${body.verificationStatus}`,
    metadata: body,
  });

  res.json({ success: true, data: rows[0] });
});

router.get('/documents/:docId/signed-url', async (req, res) => {
  const docId = Number(req.params.docId);
  const doc = await assertInSchool('admission_documents', docId, req.schoolId, 'Admission document');
  const signed = createShortLivedPrivateDocumentUrl({
    documentId: doc.id,
    storageProvider: doc.storage_provider,
    storageKey: doc.public_id,
    resourceType: doc.resource_type,
    localFileRoutePrefix: '/api/v1/admission-documents',
  });
  res.json({ success: true, data: signed });
});

// ── Approval Checklist & Transactional Enrollment ──
router.post('/applications/:appId/admit', requireAnyPermission('admissions.approve', 'admissions.manage'), async (req, res) => {
  const appId = Number(req.params.appId);
  const body = approveApplicationSchema.parse(req.body || {});

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const appRes = await client.query(
      `SELECT * FROM onboarding_applications WHERE id = $1 AND school_id = $2 FOR UPDATE`,
      [appId, req.schoolId]
    );
    const appRow = appRes.rows[0];
    if (!appRow) {
      throw new ApiError(404, 'Application not found in this school');
    }
    if (appRow.status === 'approved') {
      throw new ApiError(409, 'Application already approved and admitted');
    }
    if (appRow.status === 'rejected') {
      throw new ApiError(409, 'Rejected application cannot be approved directly');
    }

    const payload = appRow.payload || {};
    const academicYearId = body.academicYearId || appRow.academic_year_id || Number(payload.academicYearId);
    const classId = body.classId || appRow.class_id || Number(payload.classId);
    const sectionId = body.sectionId || appRow.section_id || Number(payload.sectionId);
    if (!academicYearId || !classId || !sectionId) {
      throw new ApiError(400, 'academicYearId, classId, and sectionId are required for class allotment');
    }

    await assertInSchool('academic_years', academicYearId, req.schoolId, 'Academic year', client);
    const { cls } = await assertClassAndSectionInSchool(
      {
        schoolId: req.schoolId,
        classId,
        sectionId,
        requireActive: true,
      },
      client
    );
    await assertSchoolSeatLimitTx(client, { schoolId: req.schoolId, seatType: 'student' });

    const admissionType = appRow.admission_type || payload.admissionType || 'fresh';
    const board = String(appRow.board || payload.board || 'CBSE').toUpperCase();
    if (board === 'CBSE' && admissionType === 'cbse_class10_transfer') {
      const { rows: docRows } = await client.query(
        `SELECT document_code FROM admission_documents WHERE application_id = $1 AND school_id = $2`,
        [appId, req.schoolId]
      );
      const hasMarksheetDoc = docRows.some((d) => d.document_code === 'report_card');
      const cbseChecks = payload.cbseClass10Checks || {};
      const hasPreviousClassRecord = Boolean(
        hasMarksheetDoc ||
          ((payload.previousClass || payload.previousResult) &&
            cbseChecks.class9Passed &&
            cbseChecks.regularCourseCompleted &&
            cbseChecks.previousSchoolRecognised)
      );
      if (!hasPreviousClassRecord) {
        throw new ApiError(
          400,
          'CBSE Class 10 transfer requires previous Class 9 record / marksheet and board eligibility review before admission approval'
        );
      }
    }

    const { scholarNumber, enrollmentNumber } = await generateNextScholarAndEnrollmentNumbersTx(
      client,
      {
        schoolId: req.schoolId,
        customScholarNumber: body.scholarNumber || null,
      }
    );

    // Optional eligible student login creation (if class allows login & student contact provided)
    let studentUserId = null;
    const enableStudentLogin =
      (body.enableStudentLogin ?? payload.enableStudentLogin) === true &&
      cls.allow_student_login === true;
    const stuEmail = payload.studentEmail ? normalizeEmail(payload.studentEmail) : null;
    const stuPhone = payload.studentPhone ? normalizePhone(payload.studentPhone) : null;
    if (enableStudentLogin && (stuEmail || stuPhone)) {
      const existingUser = (
        await client.query(
          `SELECT id FROM users WHERE ($1::text IS NOT NULL AND LOWER(email) = $1) OR ($2::text IS NOT NULL AND phone = $2) LIMIT 1`,
          [stuEmail, stuPhone]
        )
      ).rows[0];
      if (existingUser) {
        studentUserId = existingUser.id;
      } else {
        const tempPass = `Stu@${crypto.randomBytes(4).toString('hex')}`;
        const hash = await bcrypt.hash(tempPass, 10);
        const createdU = (
          await client.query(
            `INSERT INTO users (name, email, phone, password_hash, is_active, account_status, onboarding_status, primary_school_id, must_change_password)
             VALUES ($1, $2, $3, $4, TRUE, 'active', 'active', $5, TRUE) RETURNING id`,
            [appRow.applicant_name, stuEmail, stuPhone, hash, req.schoolId]
          )
        ).rows[0];
        studentUserId = createdU.id;
      }
      await client.query(
        `INSERT INTO user_school_roles (user_id, school_id, role, is_active)
         VALUES ($1, $2, 'student', TRUE)
         ON CONFLICT (user_id, school_id, role) DO UPDATE SET is_active = TRUE`,
        [studentUserId, req.schoolId]
      );
    }

    const { rows: stuRows } = await client.query(
      `INSERT INTO students
        (school_id, user_id, scholar_number, full_name, dob, gender, admission_date, photo_url, photo_public_id, admission_application_id, status)
       VALUES ($1, $2, $3, $4, COALESCE($5::date, '2014-01-01'::date), $6, CURRENT_DATE, $7, $8, $9, 'active')
       RETURNING *`,
      [
        req.schoolId,
        studentUserId,
        scholarNumber,
        appRow.applicant_name,
        payload.dob || null,
        ['male', 'female', 'other'].includes(payload.gender) ? payload.gender : 'other',
        payload.photoUrl || null,
        payload.photoPublicId || null,
        appId,
      ]
    );
    const student = stuRows[0];

    await client.query(
      `INSERT INTO enrollments (school_id, student_id, academic_year_id, class_id, section_id, enrollment_number, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'active')`,
      [req.schoolId, student.id, academicYearId, classId, sectionId, enrollmentNumber]
    );

    const parentRow = await upsertParentLinkTx(client, {
      schoolId: req.schoolId,
      studentId: student.id,
      parentName: payload.parentName || `${appRow.applicant_name} Parent`,
      parentPhone: appRow.contact_phone,
      parentEmail: appRow.contact_email,
      relationship: payload.parentRelationship || 'guardian',
    });

    await client.query(
      `UPDATE onboarding_applications
       SET status = 'approved',
           docs_verified = TRUE,
           step_completed = 5,
           academic_year_id = $2,
           class_id = $3,
           section_id = $4,
           approval_checklist = COALESCE($5::jsonb, approval_checklist),
           reviewed_by = $6,
           reviewed_at = NOW(),
           created_profile_id = $7,
           created_user_id = $8,
           generated_code = $9,
           updated_at = NOW()
       WHERE id = $1`,
      [
        appId,
        academicYearId,
        classId,
        sectionId,
        body.approvalChecklist ? JSON.stringify(body.approvalChecklist) : null,
        req.user.id,
        student.id,
        studentUserId,
        scholarNumber,
      ]
    );

    await writeAdminAudit(
      {
        req,
        entityType: 'admission',
        entityId: student.id,
        action: 'admit_student',
        summary: `Approved admission #${appId} -> ${scholarNumber} (${enrollmentNumber})`,
        metadata: { appId, scholarNumber, enrollmentNumber, classId, sectionId, academicYearId, parentLinked: Boolean(parentRow) },
      },
      client
    );
    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      data: {
        student,
        scholarNumber,
        enrollmentNumber,
        parentLinked: Boolean(parentRow),
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      throw new ApiError(409, 'Duplicate scholar number or enrollment conflict');
    }
    throw err;
  } finally {
    client.release();
  }
});

router.post('/applications/:appId/reject', requireAnyPermission('admissions.reject', 'admissions.manage'), async (req, res) => {
  const appId = Number(req.params.appId);
  const appRow = await assertInSchool('onboarding_applications', appId, req.schoolId, 'Application');
  if (appRow.status === 'approved') {
    throw new ApiError(409, 'Already admitted application cannot be rejected');
  }
  const { rejectionReason } = z.object({ rejectionReason: z.string().trim().min(3).max(500) }).parse(req.body);
  const { rows } = await pool.query(
    `UPDATE onboarding_applications
     SET status = 'rejected', rejection_reason = $3, reviewed_by = $4, reviewed_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND school_id = $2
     RETURNING *`,
    [appId, req.schoolId, rejectionReason, req.user.id]
  );
  await writeAdminAudit({
    req,
    entityType: 'onboarding_application',
    entityId: appId,
    action: 'reject_application',
    severity: 'warning',
    summary: `Rejected admission #${appId}: ${rejectionReason}`,
    metadata: { rejectionReason },
  });
  res.json({ success: true, data: rows[0] });
});

// ── Bulk Student Promotion ──
router.post('/promote', requireAnyPermission('admissions.approve', 'admissions.manage'), async (req, res) => {
  const body = promoteSchema.parse(req.body);
  await assertInSchool('academic_years', body.toAcademicYearId, req.schoolId, 'Academic year');
  await assertClassAndSectionInSchool({
    schoolId: req.schoolId,
    classId: body.toClassId,
    sectionId: body.toSectionId,
    requireActive: true,
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let promoted = 0;
    for (const studentId of body.studentIds) {
      await assertInSchool('students', studentId, req.schoolId, 'Student', client);
      await client.query(
        `UPDATE enrollments SET status = 'promoted' WHERE school_id = $1 AND student_id = $2 AND status = 'active'`,
        [req.schoolId, studentId]
      );
      const enrNum = formatSequenceNumber({
        prefix: 'ENR',
        seq: `${studentId}${String(Date.now()).slice(-3)}`,
        padding: 4,
      });
      await client.query(
        `INSERT INTO enrollments (school_id, student_id, academic_year_id, class_id, section_id, enrollment_number, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'active')
         ON CONFLICT (student_id, academic_year_id) DO UPDATE
           SET class_id = EXCLUDED.class_id, section_id = EXCLUDED.section_id, status = 'active'`,
        [req.schoolId, studentId, body.toAcademicYearId, body.toClassId, body.toSectionId, enrNum]
      );
      promoted += 1;
    }
    await writeAdminAudit({ req, entityType: 'promotion', entityId: body.toClassId, action: 'bulk_promote', metadata: body }, client);
    await client.query('COMMIT');
    res.json({ success: true, data: { promotedCount: promoted } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Certificates (TC, Migration, Character, Bonafide, Study) ──
router.get('/certificates', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE sc.school_id = $1';
  if (req.query.type && ['tc', 'migration', 'character', 'bonafide', 'study'].includes(String(req.query.type))) {
    params.push(String(req.query.type));
    where += ` AND sc.certificate_type = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (sc.certificate_number ILIKE $${params.length} OR s.full_name ILIKE $${params.length} OR s.scholar_number ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM student_certificates sc JOIN students s ON s.id = sc.student_id ${where}`, params),
    pool.query(
      `SELECT sc.*, s.full_name AS student_name, s.scholar_number, s.dob, c.name AS last_class_name,
              sch.name AS school_name, sch.code AS school_code
       FROM student_certificates sc
       JOIN students s ON s.id = sc.student_id
       JOIN schools sch ON sch.id = sc.school_id
       LEFT JOIN classes c ON c.id = sc.last_class_id
       ${where}
       ORDER BY sc.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/certificates', requireAnyPermission('certificates.issue', 'admissions.transfer', 'admissions.manage'), async (req, res) => {
  const body = certificateSchema.parse(req.body);
  await assertInSchool('students', body.studentId, req.schoolId, 'Student');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const enrRes = await client.query(
      `SELECT class_id, academic_year_id FROM enrollments WHERE school_id = $1 AND student_id = $2 ORDER BY id DESC LIMIT 1`,
      [req.schoolId, body.studentId]
    );
    const certNumber = await generateNextCertificateNumberTx(client, {
      schoolId: req.schoolId,
      certificateType: body.certificateType,
      defaultPrefix: CERT_PREFIX[body.certificateType] || 'TC',
    });

    const { rows } = await client.query(
      `INSERT INTO student_certificates
        (school_id, student_id, certificate_type, certificate_number, issue_date, academic_year_id,
         last_class_id, reason, conduct, remarks, is_alumni, metadata, issued_by)
       VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6, $7, $8, $9, $10, $11, $12::jsonb, $13)
       RETURNING *`,
      [
        req.schoolId,
        body.studentId,
        body.certificateType,
        certNumber,
        body.issueDate || null,
        enrRes.rows[0]?.academic_year_id ?? null,
        enrRes.rows[0]?.class_id ?? null,
        body.reason || null,
        body.conduct,
        body.remarks ?? null,
        body.isAlumni,
        JSON.stringify(body.metadata || {}),
        req.user.id,
      ]
    );

    if (body.certificateType === 'tc') {
      await client.query(
        `INSERT INTO student_transfer_certificates
          (school_id, student_id, tc_number, issue_date, reason, conduct, last_class_id, remarks, is_alumni, issued_by)
         VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6, $7, $8, $9, $10)`,
        [
          req.schoolId,
          body.studentId,
          certNumber,
          body.issueDate || null,
          body.reason || 'Transfer / Exit',
          body.conduct,
          enrRes.rows[0]?.class_id ?? null,
          body.remarks ?? null,
          body.isAlumni,
          req.user.id,
        ]
      );
      await client.query(`UPDATE students SET status = $3 WHERE id = $1 AND school_id = $2`, [
        body.studentId,
        req.schoolId,
        body.isAlumni ? 'graduated' : 'transferred',
      ]);
      await client.query(
        `UPDATE enrollments SET status = $3 WHERE school_id = $1 AND student_id = $2 AND status = 'active'`,
        [req.schoolId, body.studentId, body.isAlumni ? 'promoted' : 'transferred']
      );
    }

    await writeAdminAudit(
      {
        req,
        entityType: 'student_certificate',
        entityId: rows[0].id,
        action: `issue_${body.certificateType}_certificate`,
        summary: `Issued ${body.certificateType.toUpperCase()} certificate ${certNumber}`,
        metadata: { studentId: body.studentId, certificateType: body.certificateType, certNumber },
      },
      client
    );
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.get('/certificates/:certId/pdf', requireAnyPermission('certificates.issue', 'admissions.view', 'admissions.transfer', 'admissions.manage'), async (req, res) => {
  const certId = Number(req.params.certId);
  const { rows } = await pool.query(
    `SELECT sc.*, s.full_name AS student_name, s.scholar_number, s.dob,
            c.name AS last_class_name, sch.name AS school_name, sch.code AS school_code,
            (SELECT e.enrollment_number FROM enrollments e WHERE e.school_id = sc.school_id AND e.student_id = sc.student_id ORDER BY e.id DESC LIMIT 1) AS enrollment_number
     FROM student_certificates sc
     JOIN students s ON s.id = sc.student_id
     JOIN schools sch ON sch.id = sc.school_id
     LEFT JOIN classes c ON c.id = sc.last_class_id
     WHERE sc.id = $1 AND sc.school_id = $2
     LIMIT 1`,
    [certId, req.schoolId]
  );
  const cert = rows[0];
  if (!cert) {
    throw new ApiError(404, 'Certificate not found in this school');
  }
  const pdfBuffer = buildCertificatePdfBuffer({
    certificateType: cert.certificate_type,
    certificateNumber: cert.certificate_number,
    issueDate: cert.issue_date,
    schoolName: cert.school_name,
    schoolCode: cert.school_code,
    studentName: cert.student_name,
    scholarNumber: cert.scholar_number,
    enrollmentNumber: cert.enrollment_number,
    dob: cert.dob,
    lastClassName: cert.last_class_name,
    reason: cert.reason,
    conduct: cert.conduct,
    remarks: cert.remarks,
    isAlumni: cert.is_alumni,
  });
  const safeName = String(cert.certificate_number || `certificate-${certId}`).replace(/[^a-zA-Z0-9_-]/g, '_');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(pdfBuffer);
});

// ── Transfer Certificates (TC) & Alumni (backward compatible aliases) ──
router.get('/transfer-certificates', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE tc.school_id = $1';
  if (req.query.isAlumni === 'true') {
    where += ' AND tc.is_alumni = TRUE';
  }
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (tc.tc_number ILIKE $${params.length} OR s.full_name ILIKE $${params.length} OR s.scholar_number ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM student_transfer_certificates tc JOIN students s ON s.id = tc.student_id ${where}`, params),
    pool.query(
      `SELECT tc.*, s.full_name AS student_name, s.scholar_number, s.dob, c.name AS last_class_name,
              sch.name AS school_name, sch.code AS school_code
       FROM student_transfer_certificates tc
       JOIN students s ON s.id = tc.student_id
       JOIN schools sch ON sch.id = tc.school_id
       LEFT JOIN classes c ON c.id = tc.last_class_id
       ${where}
       ORDER BY tc.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/transfer-certificates', requireAnyPermission('certificates.issue', 'admissions.transfer', 'admissions.manage'), async (req, res) => {
  const body = issueTcSchema.parse(req.body);
  await assertInSchool('students', body.studentId, req.schoolId, 'Student');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const enrRes = await client.query(
      `SELECT class_id, academic_year_id FROM enrollments WHERE school_id = $1 AND student_id = $2 ORDER BY id DESC LIMIT 1`,
      [req.schoolId, body.studentId]
    );
    const tcNumber = await generateNextCertificateNumberTx(client, {
      schoolId: req.schoolId,
      certificateType: 'tc',
      defaultPrefix: 'TC',
    });
    const nextStudentStatus = body.isAlumni ? 'graduated' : 'transferred';

    const { rows } = await client.query(
      `INSERT INTO student_transfer_certificates
        (school_id, student_id, tc_number, issue_date, reason, conduct, last_class_id, remarks, is_alumni, issued_by)
       VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        req.schoolId,
        body.studentId,
        tcNumber,
        body.issueDate || null,
        body.reason,
        body.conduct,
        enrRes.rows[0]?.class_id ?? null,
        body.remarks ?? null,
        body.isAlumni,
        req.user.id,
      ]
    );
    await client.query(
      `INSERT INTO student_certificates
        (school_id, student_id, certificate_type, certificate_number, issue_date, academic_year_id,
         last_class_id, reason, conduct, remarks, is_alumni, issued_by)
       VALUES ($1, $2, 'tc', $3, COALESCE($4::date, CURRENT_DATE), $5, $6, $7, $8, $9, $10, $11)`,
      [
        req.schoolId,
        body.studentId,
        tcNumber,
        body.issueDate || null,
        enrRes.rows[0]?.academic_year_id ?? null,
        enrRes.rows[0]?.class_id ?? null,
        body.reason,
        body.conduct,
        body.remarks ?? null,
        body.isAlumni,
        req.user.id,
      ]
    );
    await client.query(`UPDATE students SET status = $3 WHERE id = $1 AND school_id = $2`, [
      body.studentId,
      req.schoolId,
      nextStudentStatus,
    ]);
    await client.query(
      `UPDATE enrollments SET status = $3 WHERE school_id = $1 AND student_id = $2 AND status = 'active'`,
      [req.schoolId, body.studentId, body.isAlumni ? 'graduated' : 'transferred']
    );
    await writeAdminAudit({ req, entityType: 'transfer_certificate', entityId: rows[0].id, action: 'issue_tc', metadata: { studentId: body.studentId, tcNumber, isAlumni: body.isAlumni } }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Cross-School Transfers Overview ──
router.get('/transfers', async (req, res) => {
  const { page, limit, offset } = parseListQuery(req.query);
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total FROM student_transfers WHERE source_school_id = $1 OR target_school_id = $1`,
      [req.schoolId]
    ),
    pool.query(
      `SELECT t.*, src.name AS source_school_name, tgt.name AS target_school_name, s.full_name AS student_name
       FROM student_transfers t
       JOIN schools src ON src.id = t.source_school_id
       JOIN schools tgt ON tgt.id = t.target_school_id
       LEFT JOIN students s ON s.id = t.source_student_id
       WHERE t.source_school_id = $1 OR t.target_school_id = $1
       ORDER BY t.created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.schoolId, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

export default router;
