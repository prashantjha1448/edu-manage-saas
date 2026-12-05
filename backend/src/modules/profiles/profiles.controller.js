import {
  schoolParamSchema,
  signUploadSchema,
  studentPhotoParamSchema,
  updateMyProfileSchema,
  updateStudentPhotoSchema,
  updateTeacherBioSchema,
} from './profiles.schema.js';
import {
  editMyProfile,
  editStudentPhoto,
  editTeacherBio,
  getMediaUploadSignature,
  getMyProfile,
} from './profiles.service.js';

export const getProfile = async (req, res) => {
  const data = await getMyProfile(req.user.id);
  res.status(200).json({ success: true, data });
};

export const patchProfile = async (req, res) => {
  const body = updateMyProfileSchema.parse(req.body);
  const data = await editMyProfile({ userId: req.user.id, ...body });
  res.status(200).json({ success: true, data });
};

export const patchTeacherBio = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { bio } = updateTeacherBioSchema.parse(req.body);
  const data = await editTeacherBio({ schoolId, userId: req.user.id, bio });
  res.status(200).json({ success: true, data });
};

export const patchStudentPhoto = async (req, res) => {
  const { schoolId, studentId } = studentPhotoParamSchema.parse(req.params);
  const { photoUrl } = updateStudentPhotoSchema.parse(req.body);
  const data = await editStudentPhoto({
    schoolId,
    studentId,
    photoUrl,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};

export const signCloudinaryUpload = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { folder } = signUploadSchema.parse(req.body || {});
  const data = getMediaUploadSignature({ schoolId, folder });
  res.status(200).json({ success: true, data });
};
