import {
  activateStudentLoginSchema,
  promoteStudentSchema,
  requestStudentOtpSchema,
  studentParamSchema,
} from './students.schema.js';
import {
  getStudentLoginEligibility,
  promoteStudent,
  requestStudentActivationOtp,
  verifyAndActivateStudentLogin,
} from './students.service.js';

export const checkLoginEligibility = async (req, res) => {
  const { schoolId, studentId } = studentParamSchema.parse(req.params);

  const data = await getStudentLoginEligibility({
    schoolId,
    studentId,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });

  res.status(200).json({ success: true, data });
};

export const promote = async (req, res) => {
  const { schoolId, studentId } = studentParamSchema.parse(req.params);
  const body = promoteStudentSchema.parse(req.body);

  const data = await promoteStudent({
    schoolId,
    studentId,
    ...body,
  });

  res.status(200).json({ success: true, data });
};

export const requestActivationOtp = async (req, res) => {
  const { schoolId, studentId } = studentParamSchema.parse(req.params);
  const { phone } = requestStudentOtpSchema.parse(req.body);

  const data = await requestStudentActivationOtp({
    schoolId,
    studentId,
    phone,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });

  res.status(200).json({
    success: true,
    message: 'Verification OTP sent to student phone',
    data,
  });
};

export const verifyActivationOtp = async (req, res) => {
  const { schoolId, studentId } = studentParamSchema.parse(req.params);
  const body = activateStudentLoginSchema.parse(req.body);

  const data = await verifyAndActivateStudentLogin({
    schoolId,
    studentId,
    ...body,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });

  res.status(201).json({
    success: true,
    message: 'Student login activated successfully',
    data,
  });
};
