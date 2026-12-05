import { ApiError } from '../../utils/ApiError.js';
import { createCloudinaryUploadSignature } from '../../utils/cloudinary.js';
import {
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
} from '../students/students.repository.js';
import { assertCanAccessStudent } from '../students/students.service.js';
import {
  findMyFullProfile,
  updateMyProfileById,
  updateStudentPhotoById,
  updateTeacherBioByUser,
} from './profiles.repository.js';

const defaultDeps = {
  findMyFullProfile,
  updateMyProfileById,
  updateTeacherBioByUser,
  updateStudentPhotoById,
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
  createCloudinaryUploadSignature,
};

export const getMyProfile = async (userId, deps = defaultDeps) => {
  const profile = await deps.findMyFullProfile(userId);
  if (!profile) {
    throw new ApiError(404, 'User not found');
  }
  return profile;
};

export const editMyProfile = async (
  { userId, name, bio, avatarUrl },
  deps = defaultDeps
) =>
  deps.updateMyProfileById({
    userId,
    name: name !== undefined ? name.trim() : undefined,
    bio: bio !== undefined ? bio.trim() : undefined,
    avatarUrl,
  });

export const editTeacherBio = async (
  { schoolId, userId, bio },
  deps = defaultDeps
) =>
  deps.updateTeacherBioByUser({
    schoolId,
    userId,
    bio: bio.trim(),
  });

export const editStudentPhoto = async (
  { schoolId, studentId, photoUrl, actorUserId, actorRoles },
  deps = defaultDeps
) => {
  const student = await deps.findStudentWithActiveEnrollment(studentId, schoolId);
  if (!student) {
    throw new ApiError(404, 'Student not found in this school');
  }

  const isSelf = student.user_id !== null && student.user_id === actorUserId;
  if (!isSelf) {
    await assertCanAccessStudent(
      { userId: actorUserId, schoolRoles: actorRoles, studentId },
      { isUserParentOfStudent: deps.isUserParentOfStudent }
    );
  }

  return deps.updateStudentPhotoById({ schoolId, studentId, photoUrl });
};

export const getMediaUploadSignature = (
  { schoolId, folder },
  deps = defaultDeps
) => deps.createCloudinaryUploadSignature({ schoolId, folder });
