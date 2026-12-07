import { ApiError } from '../../utils/ApiError.js';
import {
  findLeaveById,
  findLeavesByScope,
  insertLeaveRecord,
  resolveActorProfilesForLeave,
  updateLeaveStatusById,
} from './leaves.repository.js';

const defaultDeps = {
  resolveActorProfilesForLeave,
  insertLeaveRecord,
  findLeavesByScope,
  findLeaveById,
  updateLeaveStatusById,
};

export const listSchoolLeaves = async (
  { schoolId, actorUserId, actorRoles, studentId = null, scope = null },
  deps = defaultDeps
) => {
  const isAdmin = actorRoles.includes('admin');
  if (isAdmin) {
    return deps.findLeavesByScope({ schoolId, includeAll: true });
  }

  const profiles = await deps.resolveActorProfilesForLeave(actorUserId, schoolId);
  const studentIds = [];
  if (profiles.studentId) studentIds.push(profiles.studentId);
  if (profiles.parentStudentIds.length > 0) {
    if (studentId) {
      if (!profiles.parentStudentIds.includes(Number(studentId))) {
        throw new ApiError(403, 'Not authorized for this child profile');
      }
      studentIds.push(Number(studentId));
    } else {
      studentIds.push(...profiles.parentStudentIds);
    }
  }

  const includeStudentPending =
    scope === 'students' && actorRoles.includes('teacher');

  return deps.findLeavesByScope({
    schoolId,
    teacherId: profiles.teacherId,
    staffId: profiles.staffId,
    studentIds: studentIds.length > 0 ? studentIds : null,
    includeStudentPending,
  });
};

export const applyForLeave = async (
  { schoolId, actorUserId, actorRoles, leaveType, startDate, endDate, reason, studentId = null },
  deps = defaultDeps
) => {
  if (endDate < startDate) {
    throw new ApiError(400, 'endDate cannot be before startDate');
  }

  const profiles = await deps.resolveActorProfilesForLeave(actorUserId, schoolId);

  let owner = null;
  if (studentId && actorRoles.includes('parent')) {
    if (!profiles.parentStudentIds.includes(Number(studentId))) {
      throw new ApiError(403, 'You can only apply leave for your linked children');
    }
    owner = { studentId: Number(studentId) };
  } else if (actorRoles.includes('teacher') && profiles.teacherId) {
    owner = { teacherId: profiles.teacherId };
  } else if ((actorRoles.includes('guard') || actorRoles.includes('driver')) && profiles.staffId) {
    owner = { staffId: profiles.staffId };
  } else if (actorRoles.includes('parent') && profiles.parentStudentIds.length > 0) {
    owner = { studentId: profiles.parentStudentIds[0] };
  } else if (actorRoles.includes('student') && profiles.studentId) {
    owner = { studentId: profiles.studentId };
  }

  if (!owner) {
    throw new ApiError(400, 'No eligible school profile found to apply leave');
  }

  return deps.insertLeaveRecord({
    schoolId,
    ...owner,
    appliedByUserId: actorUserId,
    leaveType,
    startDate,
    endDate,
    reason: reason.trim(),
  });
};

export const reviewLeaveStatus = async (
  { schoolId, leaveId, status, reviewNote = null, actorUserId, actorRoles },
  deps = defaultDeps
) => {
  const existing = await deps.findLeaveById(leaveId, schoolId);
  if (!existing) {
    throw new ApiError(404, 'Leave request not found');
  }

  const isAdmin = actorRoles.includes('admin');
  if (status === 'cancelled') {
    if (!isAdmin && existing.applied_by_user_id !== actorUserId) {
      throw new ApiError(403, 'Only the applicant or school admin can cancel this leave');
    }
  } else if (!isAdmin) {
    const isTeacherReviewingStudent =
      actorRoles.includes('teacher') && existing.student_id !== null;
    if (!isTeacherReviewingStudent) {
      throw new ApiError(403, 'Insufficient permissions to review this leave request');
    }
  }

  return deps.updateLeaveStatusById({
    leaveId,
    schoolId,
    status,
    reviewedBy: actorUserId,
    reviewNote: reviewNote || null,
  });
};
