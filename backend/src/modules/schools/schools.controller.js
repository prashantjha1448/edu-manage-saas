import {
  classParamSchema,
  createAcademicYearSchema,
  createClassSchema,
  createSectionSchema,
  createSubjectSchema,
  listStructureQuerySchema,
  registerSchoolSchema,
  resolveSchoolQuerySchema,
  schoolParamSchema,
  updateClassSchema,
  updateSchoolBrandingSchema,
  yearParamSchema,
} from './schools.schema.js';
import {
  addAcademicYear,
  addClass,
  addSection,
  addSubject,
  editClass,
  listAcademicYears,
  listClasses,
  listSections,
  listSubjects,
  registerSchool,
  resolveSchoolLanding,
  switchCurrentAcademicYear,
  updateSchoolBranding,
} from './schools.service.js';

export const register = async (req, res) => {
  const body = registerSchoolSchema.parse(req.body);
  const data = await registerSchool({ ...body, ipAddress: req.ip });
  res.status(201).json({
    success: true,
    message: 'School registered successfully',
    data,
  });
};

export const createYear = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createAcademicYearSchema.parse(req.body);
  const data = await addAcademicYear({ schoolId, ...body });
  res.status(201).json({ success: true, data });
};

export const getYears = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await listAcademicYears(schoolId);
  res.status(200).json({ success: true, data });
};

export const setCurrentYear = async (req, res) => {
  const { schoolId, yearId } = yearParamSchema.parse(req.params);
  const data = await switchCurrentAcademicYear({ schoolId, yearId });
  res.status(200).json({ success: true, data });
};

export const createSchoolClass = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createClassSchema.parse(req.body);
  const data = await addClass({ schoolId, ...body, actorUserId: req.user?.id ?? null });
  res.status(201).json({ success: true, data });
};

export const getSchoolClasses = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const query = listStructureQuerySchema.parse(req.query);
  const data = await listClasses(schoolId, {
    activeOnly: !query.includeInactive,
    academicYearId: query.academicYearId ?? null,
  });
  res.status(200).json({ success: true, data });
};

export const patchSchoolClass = async (req, res) => {
  const { schoolId, classId } = classParamSchema.parse(req.params);
  const body = updateClassSchema.parse(req.body);
  const data = await editClass({
    schoolId,
    classId,
    ...body,
    hasAcademicYearId: Object.hasOwn(body, 'academicYearId'),
    actorUserId: req.user?.id ?? null,
  });
  res.status(200).json({ success: true, data });
};

export const createClassSection = async (req, res) => {
  const { schoolId, classId } = classParamSchema.parse(req.params);
  const body = createSectionSchema.parse(req.body);
  const data = await addSection({ schoolId, classId, ...body, actorUserId: req.user?.id ?? null });
  res.status(201).json({ success: true, data });
};

export const getClassSections = async (req, res) => {
  const { schoolId, classId } = classParamSchema.parse(req.params);
  const query = listStructureQuerySchema.parse(req.query);
  const data = await listSections({
    schoolId,
    classId,
    activeOnly: !query.includeInactive,
  });
  res.status(200).json({ success: true, data });
};

export const createSchoolSubject = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createSubjectSchema.parse(req.body);
  const data = await addSubject({ schoolId, ...body });
  res.status(201).json({ success: true, data });
};

export const getSchoolSubjects = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await listSubjects(schoolId);
  res.status(200).json({ success: true, data });
};

export const resolvePublicSite = async (req, res) => {
  const query = resolveSchoolQuerySchema.parse(req.query);
  const data = await resolveSchoolLanding(query);
  res.status(200).json({ success: true, data });
};

export const patchSchoolBranding = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = updateSchoolBrandingSchema.parse(req.body);
  const data = await updateSchoolBranding({
    schoolId,
    ...body,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};
