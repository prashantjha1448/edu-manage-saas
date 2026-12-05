import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import {
  addTimetableSlot,
  computeMarksheetSummary,
  getStudentExamResult,
  submitBulkMarks,
} from '../src/modules/academics/academics.service.js';

describe('Phase 5: Academics Business Logic & Access Control', () => {
  it('computes marksheet total, percentage and grade cleanly', () => {
    const summary = computeMarksheetSummary([
      { max_marks: 100, marks_obtained: 92, is_absent: false },
      { max_marks: 100, marks_obtained: 84, is_absent: false },
      { max_marks: 100, marks_obtained: null, is_absent: true },
    ]);

    assert.equal(summary.subjectsCount, 3);
    assert.equal(summary.totalMax, 300);
    assert.equal(summary.totalObtained, 176);
    assert.equal(summary.percentage, 58.67);
    assert.equal(summary.grade, 'D');
  });

  it('rejects timetable slot when endTime <= startTime', async () => {
    await assert.rejects(
      () =>
        addTimetableSlot({
          schoolId: 1,
          academicYearId: 1,
          classId: 5,
          sectionId: 2,
          subjectId: 3,
          teacherId: 4,
          dayOfWeek: 1,
          periodNumber: 1,
          startTime: '09:00',
          endTime: '08:30',
        }),
      { statusCode: 400 }
    );
  });

  it('rejects marksObtained > maxMarks and duplicate studentId entries', async () => {
    await assert.rejects(
      () =>
        submitBulkMarks({
          schoolId: 1,
          examId: 2,
          classId: 5,
          subjectId: 3,
          maxMarks: 100,
          entries: [{ studentId: 10, marksObtained: 105, isAbsent: false }],
          enteredBy: 1,
        }),
      { statusCode: 400 }
    );

    await assert.rejects(
      () =>
        submitBulkMarks({
          schoolId: 1,
          examId: 2,
          classId: 5,
          subjectId: 3,
          maxMarks: 100,
          entries: [
            { studentId: 10, marksObtained: 80, isAbsent: false },
            { studentId: 10, marksObtained: 85, isAbsent: false },
          ],
          enteredBy: 1,
        }),
      { statusCode: 400 }
    );
  });

  it('hides unpublished exam results from parents/students while allowing staff preview', async () => {
    const mockStudent = { id: 10, user_id: 55, scholar_number: 'CHH-101', full_name: 'Aarav' };
    const unpublishedExam = { id: 2, name: 'Midterm', is_published: false };

    await assert.rejects(
      () =>
        getStudentExamResult(
          { schoolId: 1, examId: 2, studentId: 10, actorUserId: 55, actorRoles: ['student'] },
          {
            findStudentWithActiveEnrollment: async () => mockStudent,
            isUserParentOfStudent: async () => false,
            findExamAndStudentMarks: async () => ({ exam: unpublishedExam, marks: [] }),
          }
        ),
      { statusCode: 403 }
    );

    const preview = await getStudentExamResult(
      { schoolId: 1, examId: 2, studentId: 10, actorUserId: 99, actorRoles: ['teacher'] },
      {
        findStudentWithActiveEnrollment: async () => mockStudent,
        isUserParentOfStudent: async () => false,
        findExamAndStudentMarks: async () => ({
          exam: unpublishedExam,
          marks: [{ max_marks: 100, marks_obtained: 95, is_absent: false }],
        }),
      }
    );

    assert.equal(preview.summary.grade, 'A+');
  });
});

describe('Phase 5 HTTP Academics Route Protection', () => {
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

  it('rejects unauthenticated academics endpoints with 401', async () => {
    const ttRes = await fetch(
      `${baseUrl}/api/v1/schools/1/academics/timetables?academicYearId=1&sectionId=2`
    );
    assert.equal(ttRes.status, 401);

    const evRes = await fetch(`${baseUrl}/api/v1/schools/1/academics/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(evRes.status, 401);
  });
});
