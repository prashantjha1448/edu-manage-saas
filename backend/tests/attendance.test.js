import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import {
  getStudentAttendanceHistory,
  markBulkStudentAttendance,
  markEmployeeAttendance,
  summarizeAttendance,
} from '../src/modules/attendance/attendance.service.js';

describe('Phase 3: Attendance Business Logic & Isolation', () => {
  it('summarizes attendance counts accurately', () => {
    const summary = summarizeAttendance([
      { status: 'present' },
      { status: 'present' },
      { status: 'absent' },
      { status: 'late' },
    ]);
    assert.deepEqual(summary, {
      total: 4,
      present: 2,
      absent: 1,
      late: 1,
      half_day: 0,
      excused: 0,
      on_leave: 0,
    });
  });

  it('rejects duplicate studentId entries in bulk attendance payload', async () => {
    await assert.rejects(
      () =>
        markBulkStudentAttendance({
          schoolId: 1,
          classId: 5,
          attendanceDate: '2026-12-05',
          records: [
            { studentId: 10, status: 'present' },
            { studentId: 10, status: 'absent' },
          ],
          markedBy: 2,
        }),
      { statusCode: 400 }
    );
  });

  it('blocks unrelated parent and another student from viewing student attendance', async () => {
    const mockStudent = {
      id: 10,
      school_id: 1,
      user_id: 55,
      scholar_number: 'CHH-101',
      full_name: 'Aarav Sharma',
    };

    await assert.rejects(
      () =>
        getStudentAttendanceHistory(
          {
            schoolId: 1,
            studentId: 10,
            fromDate: '2026-12-01',
            toDate: '2026-12-05',
            actorUserId: 99,
            actorRoles: ['parent'],
          },
          {
            findStudentWithActiveEnrollment: async () => mockStudent,
            isUserParentOfStudent: async () => false,
          }
        ),
      { statusCode: 403 }
    );

    await assert.rejects(
      () =>
        getStudentAttendanceHistory(
          {
            schoolId: 1,
            studentId: 10,
            fromDate: '2026-12-01',
            toDate: '2026-12-05',
            actorUserId: 56,
            actorRoles: ['student'],
          },
          {
            findStudentWithActiveEnrollment: async () => mockStudent,
            isUserParentOfStudent: async () => false,
          }
        ),
      { statusCode: 403 }
    );
  });

  it('allows linked parent and self student to view attendance history with summary', async () => {
    const mockStudent = {
      id: 10,
      school_id: 1,
      user_id: 55,
      scholar_number: 'CHH-101',
      full_name: 'Aarav Sharma',
    };

    const res = await getStudentAttendanceHistory(
      {
        schoolId: 1,
        studentId: 10,
        fromDate: '2026-12-01',
        toDate: '2026-12-05',
        actorUserId: 55,
        actorRoles: ['student'],
      },
      {
        findStudentWithActiveEnrollment: async () => mockStudent,
        isUserParentOfStudent: async () => false,
        findStudentAttendanceRange: async () => [
          { id: 1, attendance_date: '2026-12-05', status: 'present' },
          { id: 2, attendance_date: '2026-12-04', status: 'absent' },
        ],
      }
    );

    assert.equal(res.summary.total, 2);
    assert.equal(res.summary.present, 1);
    assert.equal(res.summary.absent, 1);
  });

  it('rejects employee attendance when checkOutAt is before checkInAt', async () => {
    await assert.rejects(
      () =>
        markEmployeeAttendance({
          schoolId: 1,
          employeeType: 'staff',
          employeeId: 4,
          attendanceDate: '2026-12-05',
          status: 'present',
          checkInAt: '2026-12-05T09:00:00Z',
          checkOutAt: '2026-12-05T08:00:00Z',
          markedBy: 1,
        }),
      { statusCode: 400 }
    );
  });
});

describe('Phase 3 HTTP Attendance Route Protection', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects unauthenticated student and employee attendance requests with 401', async () => {
    const sRes = await fetch(`${baseUrl}/api/v1/schools/1/attendance/students/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(sRes.status, 401);

    const eRes = await fetch(`${baseUrl}/api/v1/schools/1/attendance/employees?date=2026-12-05`);
    assert.equal(eRes.status, 401);
  });
});
