import { ApiError } from '../../utils/ApiError.js';
import {
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
} from '../students/students.repository.js';
import { assertCanAccessStudent } from '../students/students.service.js';
import {
  bulkUpsertStudentAttendanceTx,
  findClassAttendanceByDate,
  findEmployeeAttendanceByDate,
  findStudentAttendanceRange,
  upsertEmployeeAttendanceTx,
} from './attendance.repository.js';

const defaultDeps = {
  bulkUpsertStudentAttendanceTx,
  findClassAttendanceByDate,
  findStudentAttendanceRange,
  upsertEmployeeAttendanceTx,
  findEmployeeAttendanceByDate,
  findStudentWithActiveEnrollment,
  isUserParentOfStudent,
};

export const summarizeAttendance = (records) => {
  const summary = {
    total: records.length,
    present: 0,
    absent: 0,
    late: 0,
    half_day: 0,
    excused: 0,
    on_leave: 0,
  };
  for (const r of records) {
    if (Object.hasOwn(summary, r.status)) {
      summary[r.status] += 1;
    }
  }
  return summary;
};

export const markBulkStudentAttendance = async (
  { schoolId, classId, sectionId, attendanceDate, records, markedBy, ipAddress },
  deps = defaultDeps
) => {
  const uniqueIds = new Set(records.map((r) => r.studentId));
  if (uniqueIds.size !== records.length) {
    throw new ApiError(400, 'Duplicate studentId entries in attendance payload');
  }

  const saved = await deps.bulkUpsertStudentAttendanceTx({
    schoolId,
    classId,
    sectionId: sectionId ?? null,
    attendanceDate,
    records,
    markedBy,
    ipAddress,
  });

  return {
    attendanceDate,
    classId,
    sectionId: sectionId ?? null,
    count: saved.length,
    records: saved,
  };
};

export const getClassAttendanceSheet = async (
  { schoolId, classId, sectionId, attendanceDate },
  deps = defaultDeps
) => {
  const rows = await deps.findClassAttendanceByDate({
    schoolId,
    classId,
    sectionId: sectionId ?? null,
    attendanceDate,
  });

  return {
    attendanceDate,
    classId,
    sectionId: sectionId ?? null,
    students: rows,
  };
};

export const getStudentAttendanceHistory = async (
  { schoolId, studentId, fromDate, toDate, actorUserId, actorRoles },
  deps = defaultDeps
) => {
  if (fromDate > toDate) {
    throw new ApiError(400, 'fromDate cannot be after toDate');
  }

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

  const records = await deps.findStudentAttendanceRange({
    schoolId,
    studentId,
    fromDate,
    toDate,
  });

  return {
    studentId,
    scholarNumber: student.scholar_number,
    fullName: student.full_name,
    fromDate,
    toDate,
    summary: summarizeAttendance(records),
    records,
  };
};

export const markEmployeeAttendance = async (
  {
    schoolId,
    employeeType,
    employeeId,
    attendanceDate,
    status,
    checkInAt,
    checkOutAt,
    remarks,
    markedBy,
    ipAddress,
  },
  deps = defaultDeps
) => {
  if (checkInAt && checkOutAt && new Date(checkOutAt) < new Date(checkInAt)) {
    throw new ApiError(400, 'checkOutAt cannot be earlier than checkInAt');
  }

  return deps.upsertEmployeeAttendanceTx({
    schoolId,
    employeeType,
    employeeId,
    attendanceDate,
    status,
    checkInAt: checkInAt || null,
    checkOutAt: checkOutAt || null,
    remarks: remarks || null,
    markedBy,
    ipAddress,
  });
};

export const getDailyEmployeeAttendance = async (
  { schoolId, attendanceDate, employeeType },
  deps = defaultDeps
) => {
  const records = await deps.findEmployeeAttendanceByDate({
    schoolId,
    attendanceDate,
    employeeType: employeeType || null,
  });

  return {
    attendanceDate,
    employeeType: employeeType || 'all',
    summary: summarizeAttendance(records),
    records,
  };
};
