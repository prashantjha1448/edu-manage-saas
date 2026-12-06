import {
  applicationsQuerySchema,
  auditLogsQuerySchema,
  manageRoleSchema,
  memberParamSchema,
  schoolParamSchema,
  staffParamSchema,
  staffQuerySchema,
  studentParamSchema,
  studentsQuerySchema,
  teacherParamSchema,
  teachersQuerySchema,
  updateStaffSchema,
  updateStudentSchema,
  updateTeacherSchema,
} from './admin.schema.js';
import {
  listTicketsQuerySchema,
  schoolCreateTicketSchema,
} from '../platform/platform.schema.js';
import {
  createSupportTicket,
  listSupportTickets,
} from '../platform/platform.service.js';
import {
  fetchApplications,
  fetchAuditLogs,
  fetchDashboardStats,
  fetchStaff,
  fetchStudents,
  fetchTeachers,
  manageMemberRole,
  modifyStaff,
  modifyStudent,
  modifyTeacher,
} from './admin.service.js';

const toOffset = (page, limit) => (page - 1) * limit;

export const getDashboard = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await fetchDashboardStats(schoolId);
  res.status(200).json({ success: true, data });
};

export const getApplications = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { limit, page, status, applicantType } = applicationsQuerySchema.parse(req.query);
  const data = await fetchApplications({
    schoolId,
    status: status || null,
    applicantType: applicantType || null,
    limit,
    offset: toOffset(page, limit),
  });
  res.status(200).json({ success: true, data });
};

export const getStudents = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { limit, page, status, search } = studentsQuerySchema.parse(req.query);
  const data = await fetchStudents({
    schoolId,
    status: status || null,
    search: search || null,
    limit,
    offset: toOffset(page, limit),
  });
  res.status(200).json({ success: true, data });
};

export const patchStudent = async (req, res) => {
  const { schoolId, studentId } = studentParamSchema.parse(req.params);
  const body = updateStudentSchema.parse(req.body);
  const data = await modifyStudent({
    schoolId,
    studentId,
    ...body,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getTeachers = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { limit, page, status } = teachersQuerySchema.parse(req.query);
  const data = await fetchTeachers({
    schoolId,
    status: status || null,
    limit,
    offset: toOffset(page, limit),
  });
  res.status(200).json({ success: true, data });
};

export const patchTeacher = async (req, res) => {
  const { schoolId, teacherId } = teacherParamSchema.parse(req.params);
  const body = updateTeacherSchema.parse(req.body);
  const data = await modifyTeacher({
    schoolId,
    teacherId,
    ...body,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getStaff = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { limit, page, staffType, status } = staffQuerySchema.parse(req.query);
  const data = await fetchStaff({
    schoolId,
    staffType: staffType || null,
    status: status || null,
    limit,
    offset: toOffset(page, limit),
  });
  res.status(200).json({ success: true, data });
};

export const patchStaff = async (req, res) => {
  const { schoolId, staffId } = staffParamSchema.parse(req.params);
  const body = updateStaffSchema.parse(req.body);
  const data = await modifyStaff({
    schoolId,
    staffId,
    ...body,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const patchMemberRole = async (req, res) => {
  const { schoolId, userId } = memberParamSchema.parse(req.params);
  const { role, isActive } = manageRoleSchema.parse(req.body);
  const data = await manageMemberRole({
    schoolId,
    targetUserId: userId,
    role,
    isActive,
    actorUserId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
};

export const getAuditLogs = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { limit, page, action } = auditLogsQuerySchema.parse(req.query);
  const data = await fetchAuditLogs({
    schoolId,
    action: action || null,
    limit,
    offset: toOffset(page, limit),
  });
  res.status(200).json({ success: true, data });
};

export const getAdminSupportTickets = async (req, res) => {
  const { status, priority, limit } = listTicketsQuerySchema.parse(req.query);
  const data = await listSupportTickets({
    schoolId: req.schoolId,
    status,
    priority,
    limit,
  });
  res.status(200).json({ success: true, data });
};

export const postAdminSupportTicket = async (req, res) => {
  const body = schoolCreateTicketSchema.parse(req.body);
  const data = await createSupportTicket({
    ...body,
    schoolId: req.schoolId,
    raisedByUserId: req.user.id,
    raisedByName: req.user.name,
    raisedByContact: req.user.email || req.user.phone || null,
  });
  res.status(201).json({ success: true, data });
};
