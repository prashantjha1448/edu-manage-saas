import bcrypt from 'bcrypt';
import { ApiError } from '../../utils/ApiError.js';
import { cacheAside, cacheKeys, invalidateCache } from '../../utils/cache.js';
import { normalizeEmail, normalizePhone } from '../../utils/identifier.js';
import { normalizeSectionName } from '../schoolAdmin/shared.js';
import {
  createAcademicYearTx,
  createClass,
  createSection,
  createSubject,
  findAcademicYearsBySchool,
  findClassesBySchool,
  findSectionsByClass,
  findSubjectsBySchool,
  registerSchoolWithAdminTx,
  resolvePublicSchoolSite,
  setCurrentAcademicYearTx,
  updateClassById,
  upsertSchoolBrandingTx,
} from './schools.repository.js';

const BCRYPT_ROUNDS = 10;

const defaultDeps = {
  registerSchoolWithAdminTx,
  createAcademicYearTx,
  setCurrentAcademicYearTx,
  findAcademicYearsBySchool,
  createClass,
  findClassesBySchool,
  updateClassById,
  createSection,
  findSectionsByClass,
  createSubject,
  findSubjectsBySchool,
  resolvePublicSchoolSite,
  upsertSchoolBrandingTx,
  cacheAside,
  invalidateCache,
};

export const registerSchool = async (
  {
    schoolName,
    schoolCode,
    schoolEmail,
    schoolPhone,
    adminName,
    adminEmail,
    adminPhone,
    adminPassword,
    ipAddress,
  },
  deps = defaultDeps
) => {
  const normalizedAdminEmail = adminEmail ? normalizeEmail(adminEmail) : null;
  const normalizedAdminPhone = adminPhone ? normalizePhone(adminPhone) : null;
  if (!normalizedAdminEmail && !normalizedAdminPhone) {
    throw new ApiError(400, 'Admin email or phone is required');
  }

  const passwordHash = await bcrypt.hash(adminPassword, BCRYPT_ROUNDS);

  return deps.registerSchoolWithAdminTx({
    schoolName: schoolName.trim(),
    schoolCode: schoolCode.trim().toUpperCase(),
    schoolEmail: schoolEmail ? normalizeEmail(schoolEmail) : null,
    schoolPhone: schoolPhone ? normalizePhone(schoolPhone) : null,
    adminName: adminName.trim(),
    adminEmail: normalizedAdminEmail,
    adminPhone: normalizedAdminPhone,
    passwordHash,
    ipAddress,
  });
};

export const addAcademicYear = async (
  { schoolId, name, startDate, endDate, isCurrent },
  deps = defaultDeps
) => {
  if (endDate <= startDate) {
    throw new ApiError(400, 'endDate must be after startDate');
  }
  const created = await deps.createAcademicYearTx({
    schoolId,
    name: name.trim(),
    startDate,
    endDate,
    isCurrent: Boolean(isCurrent),
  });
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolAcademicYears(schoolId));
  return created;
};

export const switchCurrentAcademicYear = async (
  { schoolId, yearId },
  deps = defaultDeps
) => {
  const updated = await deps.setCurrentAcademicYearTx({ schoolId, yearId });
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolAcademicYears(schoolId));
  return updated;
};

export const listAcademicYears = async (schoolId, deps = defaultDeps) =>
  (deps.cacheAside || cacheAside)({
    key: cacheKeys.schoolAcademicYears(schoolId),
    ttlSeconds: 300,
    fetcher: () => deps.findAcademicYearsBySchool(schoolId),
  });

export const addClass = async (
  { schoolId, name, displayOrder, allowStudentLogin, isActive = true, academicYearId = null, actorUserId = null },
  deps = defaultDeps
) => {
  const created = await deps.createClass({
    schoolId,
    name: name.trim(),
    displayOrder: displayOrder ?? 0,
    allowStudentLogin: Boolean(allowStudentLogin),
    isActive: Boolean(isActive),
    academicYearId: academicYearId ?? null,
    actorUserId,
  });
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolClasses(schoolId));
  return created;
};

export const listClasses = async (schoolId, optionsOrDeps = {}, maybeDeps = defaultDeps) => {
  const isLegacyDepsCall =
    optionsOrDeps &&
    (typeof optionsOrDeps.cacheAside === 'function' ||
      typeof optionsOrDeps.findClassesBySchool === 'function');
  const options = isLegacyDepsCall ? {} : optionsOrDeps;
  const deps = isLegacyDepsCall ? optionsOrDeps : maybeDeps;
  const { activeOnly = true, academicYearId = null } = options;

  if (activeOnly && !academicYearId) {
    return (deps.cacheAside || cacheAside)({
      key: cacheKeys.schoolClasses(schoolId),
      ttlSeconds: 300,
      fetcher: () => deps.findClassesBySchool(schoolId, { activeOnly: true }),
    });
  }
  return deps.findClassesBySchool(schoolId, { activeOnly, academicYearId });
};

export const editClass = async (
  {
    schoolId,
    classId,
    name,
    displayOrder,
    allowStudentLogin,
    isActive,
    academicYearId,
    hasAcademicYearId = false,
    actorUserId = null,
  },
  deps = defaultDeps
) => {
  const updated = await deps.updateClassById({
    schoolId,
    classId,
    name: name !== undefined ? name.trim() : undefined,
    displayOrder,
    allowStudentLogin,
    isActive,
    academicYearId,
    hasAcademicYearId,
    actorUserId,
  });
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolClasses(schoolId));
  return updated;
};

export const addSection = async (
  { schoolId, classId, name, capacity, displayOrder, isActive = true, actorUserId = null },
  deps = defaultDeps
) =>
  deps.createSection({
    schoolId,
    classId,
    name: normalizeSectionName(name),
    capacity: capacity ?? null,
    displayOrder,
    isActive: Boolean(isActive),
    actorUserId,
  });

export const listSections = async ({ schoolId, classId, activeOnly = true }, deps = defaultDeps) =>
  deps.findSectionsByClass({ schoolId, classId, activeOnly });

export const addSubject = async ({ schoolId, name, code }, deps = defaultDeps) => {
  const created = await deps.createSubject({
    schoolId,
    name: name.trim(),
    code: code ? code.trim().toUpperCase() : null,
  });
  await (deps.invalidateCache || invalidateCache)(cacheKeys.schoolSubjects(schoolId));
  return created;
};

export const listSubjects = async (schoolId, deps = defaultDeps) =>
  (deps.cacheAside || cacheAside)({
    key: cacheKeys.schoolSubjects(schoolId),
    ttlSeconds: 300,
    fetcher: () => deps.findSubjectsBySchool(schoolId),
  });

export const resolveSchoolLanding = async (query, deps = defaultDeps) => {
  const site = await deps.resolvePublicSchoolSite(query);
  if (!site) {
    throw new ApiError(404, 'School website not found');
  }
  return site;
};

export const updateSchoolBranding = async (params, deps = defaultDeps) =>
  deps.upsertSchoolBrandingTx(params);
