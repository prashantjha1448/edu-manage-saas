import { ApiError } from '../../utils/ApiError.js';
import { cacheAside, cacheKeys, invalidateCache } from '../../utils/cache.js';
import {
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
} from '../students/students.repository.js';
import { assertCanAccessStudent } from '../students/students.service.js';
import {
  addBusStop,
  assignStudentToBusTx,
  createBusRoute,
  findRoutesWithStops,
  findStudentBusAssignment,
} from './transport.repository.js';

const defaultDeps = {
  createBusRoute,
  findRoutesWithStops,
  addBusStop,
  assignStudentToBusTx,
  findStudentBusAssignment,
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
};

export const registerBusRoute = async (params, deps = defaultDeps) => {
  const route = await deps.createBusRoute({
    ...params,
    routeName: params.routeName.trim(),
    routeCode: params.routeCode.trim().toUpperCase(),
    vehicleNumber: params.vehicleNumber.trim().toUpperCase(),
  });
  await invalidateCache(cacheKeys.schoolBusRoutes(params.schoolId));
  return route;
};

export const listBusRoutes = async (schoolId, deps = defaultDeps) =>
  cacheAside({
    key: cacheKeys.schoolBusRoutes(schoolId),
    ttlSeconds: 300,
    fetcher: () => deps.findRoutesWithStops(schoolId),
  });

export const addRouteStop = async (params, deps = defaultDeps) => {
  if (params.dropTime <= params.pickupTime) {
    throw new ApiError(400, 'dropTime must be after pickupTime');
  }
  const stop = await deps.addBusStop({
    ...params,
    stopName: params.stopName.trim(),
  });
  await invalidateCache(cacheKeys.schoolBusRoutes(params.schoolId));
  return stop;
};

export const assignStudentTransport = async (params, deps = defaultDeps) =>
  deps.assignStudentToBusTx(params);

export const getStudentTransport = async (
  { schoolId, studentId, actorUserId, actorRoles },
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

  const assignment = await deps.findStudentBusAssignment({ schoolId, studentId });
  return {
    studentId,
    scholarNumber: student.scholar_number,
    fullName: student.full_name,
    assignment,
  };
};
