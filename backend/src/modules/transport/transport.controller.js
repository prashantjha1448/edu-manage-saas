import {
  assignBusSchema,
  createRouteSchema,
  createStopSchema,
  routeParamSchema,
  schoolParamSchema,
  studentParamSchema,
} from './transport.schema.js';
import {
  addRouteStop,
  assignStudentTransport,
  getStudentTransport,
  listBusRoutes,
  registerBusRoute,
} from './transport.service.js';

export const createRoute = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = createRouteSchema.parse(req.body);
  const data = await registerBusRoute({ schoolId, ...body });
  res.status(201).json({ success: true, data });
};

export const getRoutes = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const data = await listBusRoutes(schoolId);
  res.status(200).json({ success: true, data });
};

export const createStop = async (req, res) => {
  const { schoolId, routeId } = routeParamSchema.parse(req.params);
  const body = createStopSchema.parse(req.body);
  const data = await addRouteStop({ schoolId, routeId, ...body });
  res.status(201).json({ success: true, data });
};

export const assignStudent = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = assignBusSchema.parse(req.body);
  const data = await assignStudentTransport({ schoolId, ...body });
  res.status(200).json({ success: true, data });
};

export const getStudentBus = async (req, res) => {
  const { schoolId, studentId } = studentParamSchema.parse(req.params);
  const data = await getStudentTransport({
    schoolId,
    studentId,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });
  res.status(200).json({ success: true, data });
};
