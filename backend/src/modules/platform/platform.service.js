import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { normalizeEmail, normalizePhone } from '../../utils/identifier.js';
import {
  createSchoolInquiry,
  findAllOnboardedSchoolsForOwner,
  findSchoolInquiries,
  provisionSchoolFromInquiryTx,
  updateSchoolInquiryStatus,
} from './platform.repository.js';

const BCRYPT_ROUNDS = 10;

const defaultDeps = {
  createSchoolInquiry,
  findSchoolInquiries,
  updateSchoolInquiryStatus,
  provisionSchoolFromInquiryTx,
  findAllOnboardedSchoolsForOwner,
};

export const generateInquiryReference = () => {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `INQ-${new Date().getFullYear()}-${rand}`;
};

export const submitSchoolInquiry = async (params, deps = defaultDeps) => {
  const normalizedEmail = normalizeEmail(params.contactEmail);
  const normalizedPhone = normalizePhone(params.contactPhone);
  const referenceCode = generateInquiryReference();

  return deps.createSchoolInquiry({
    ...params,
    referenceCode,
    contactEmail: normalizedEmail,
    contactPhone: normalizedPhone,
    preferredSlug: params.preferredSlug || null,
    preferredDomain: params.preferredDomain || null,
    message: params.message || null,
  });
};

export const listSchoolInquiries = async ({ status }, deps = defaultDeps) =>
  deps.findSchoolInquiries({ status });

export const markInquiryStatus = async (params, deps = defaultDeps) =>
  deps.updateSchoolInquiryStatus(params);

export const provisionSchoolFromInquiry = async (params, deps = defaultDeps) => {
  const passwordHash = await bcrypt.hash(params.adminPassword, BCRYPT_ROUNDS);
  return deps.provisionSchoolFromInquiryTx({
    inquiryId: params.inquiryId,
    schoolCode: params.schoolCode,
    slug: params.slug,
    customDomain: params.customDomain ?? null,
    adminNameOverride: params.adminName ?? null,
    adminEmailOverride: params.adminEmail ? normalizeEmail(params.adminEmail) : null,
    adminPhoneOverride: params.adminPhone ? normalizePhone(params.adminPhone) : null,
    passwordHash,
    primaryColor: params.primaryColor,
    reviewNotes: params.reviewNotes ?? null,
    reviewerUserId: params.reviewerUserId,
    ipAddress: params.ipAddress,
  });
};

export const listPlatformSchoolsSummary = async (deps = defaultDeps) =>
  deps.findAllOnboardedSchoolsForOwner();
