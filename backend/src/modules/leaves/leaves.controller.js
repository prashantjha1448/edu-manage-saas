import {
  createLeaveSchema,
  leaveIdParamSchema,
  schoolParamSchema,
  updateLeaveStatusSchema,
} from './leaves.schema.js';
import {
  applyForLeave,
  listSchoolLeaves,
  reviewLeaveStatus,
} from './leaves.service.js';

export const getLeaves = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const studentId = req.query.studentId ? Number(req.query.studentId) : null;
  const scope = typeof req.query.scope === 'string' ? req.query.scope : null;

  const data = await listSchoolLeaves({
    schoolId,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
    studentId,
    scope,
  });

  res.status(200).json({ success: true, data });
};

export const postLeave = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createLeaveSchema.parse(req.body);
  const data = await applyForLeave({
    schoolId,
    ...body,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(201).json({ success: true, data });
};

export const patchLeaveStatus = async (req, res) => {
  const { schoolId, leaveId } = leaveIdParamSchema.parse(req.params);
  const body = updateLeaveStatusSchema.parse(req.body);
  const data = await reviewLeaveStatus({
    schoolId,
    leaveId,
    ...body,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};
