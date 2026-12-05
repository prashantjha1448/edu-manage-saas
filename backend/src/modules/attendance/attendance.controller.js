import {
  bulkStudentAttendanceSchema,
  classSheetQuerySchema,
  employeeAttendanceQuerySchema,
  markEmployeeAttendanceSchema,
  schoolParamSchema,
  studentAttendanceParamSchema,
  studentHistoryQuerySchema,
} from './attendance.schema.js';
import {
  getClassAttendanceSheet,
  getDailyEmployeeAttendance,
  getStudentAttendanceHistory,
  markBulkStudentAttendance,
  markEmployeeAttendance,
} from './attendance.service.js';

export const markStudentsBulk = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = bulkStudentAttendanceSchema.parse(req.body);

  const data = await markBulkStudentAttendance({
    schoolId,
    ...body,
    markedBy: req.user.id,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'Student attendance saved',
    data,
  });
};

export const getClassSheet = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { date, classId, sectionId } = classSheetQuerySchema.parse(req.query);

  const data = await getClassAttendanceSheet({
    schoolId,
    classId,
    sectionId,
    attendanceDate: date,
  });

  res.status(200).json({ success: true, data });
};

export const getStudentHistory = async (req, res) => {
  const { schoolId, studentId } = studentAttendanceParamSchema.parse(req.params);
  const { from, to } = studentHistoryQuerySchema.parse(req.query);

  const data = await getStudentAttendanceHistory({
    schoolId,
    studentId,
    fromDate: from,
    toDate: to,
    actorUserId: req.user.id,
    actorRoles: req.schoolRoles,
  });

  res.status(200).json({ success: true, data });
};

export const markEmployee = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const body = markEmployeeAttendanceSchema.parse(req.body);

  const data = await markEmployeeAttendance({
    schoolId,
    ...body,
    markedBy: req.user.id,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'Employee attendance saved',
    data,
  });
};

export const getEmployeesByDate = async (req, res) => {
  const { schoolId } = schoolParamSchema.parse(req.params);
  const { date, employeeType } = employeeAttendanceQuerySchema.parse(req.query);

  const data = await getDailyEmployeeAttendance({
    schoolId,
    attendanceDate: date,
    employeeType,
  });

  res.status(200).json({ success: true, data });
};
