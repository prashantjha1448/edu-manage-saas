import { ApiError } from '../../utils/ApiError.js';
import { normalizePhone } from '../../utils/identifier.js';
import {
  getSchoolAuditLogDetail,
  getSchoolDashboardStats,
  listOnboardingApplications,
  listSchoolAuditLogs,
  listSchoolStaff,
  listSchoolStudents,
  listSchoolTeachers,
  setMemberSchoolRoleTx,
  updateSchoolStaffTx,
  updateSchoolStudentTx,
  updateSchoolTeacherTx,
} from './admin.repository.js';

const defaultDeps = {
  getSchoolDashboardStats,
  listOnboardingApplications,
  listSchoolStudents,
  updateSchoolStudentTx,
  listSchoolTeachers,
  updateSchoolTeacherTx,
  listSchoolStaff,
  updateSchoolStaffTx,
  setMemberSchoolRoleTx,
  listSchoolAuditLogs,
  getSchoolAuditLogDetail,
};

export const fetchDashboardStats = async (schoolId, options = {}, deps = defaultDeps) => {
  if (typeof options === 'object' && options !== null && typeof options.getSchoolDashboardStats === 'function') {
    return options.getSchoolDashboardStats(schoolId);
  }
  return deps.getSchoolDashboardStats(schoolId, options);
};

export const fetchApplications = async (params, deps = defaultDeps) =>
  deps.listOnboardingApplications(params);

export const fetchStudents = async (params, deps = defaultDeps) =>
  deps.listSchoolStudents(params);

export const modifyStudent = async (params, deps = defaultDeps) =>
  deps.updateSchoolStudentTx({
    ...params,
    fullName: params.fullName !== undefined ? params.fullName.trim() : undefined,
  });

export const fetchTeachers = async (params, deps = defaultDeps) =>
  deps.listSchoolTeachers(params);

export const modifyTeacher = async (params, deps = defaultDeps) =>
  deps.updateSchoolTeacherTx(params);

export const fetchStaff = async (params, deps = defaultDeps) =>
  deps.listSchoolStaff(params);

export const modifyStaff = async (params, deps = defaultDeps) =>
  deps.updateSchoolStaffTx({
    ...params,
    phone: params.phone !== undefined ? normalizePhone(params.phone) : undefined,
  });

export const manageMemberRole = async (
  { schoolId, targetUserId, role, isActive, actorUserId, ipAddress },
  deps = defaultDeps
) => {
  if (targetUserId === actorUserId && role === 'admin' && !isActive) {
    throw new ApiError(400, 'Cannot deactivate your own admin role');
  }
  return deps.setMemberSchoolRoleTx({
    schoolId,
    targetUserId,
    role,
    isActive,
    actorUserId,
    ipAddress,
  });
};

export const fetchAuditLogs = async (params, deps = defaultDeps) =>
  deps.listSchoolAuditLogs(params);

export const fetchAuditLogDetail = async (params, deps = defaultDeps) =>
  deps.getSchoolAuditLogDetail(params);
