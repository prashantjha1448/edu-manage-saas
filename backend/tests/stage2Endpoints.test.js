import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { getMySalarySlips } from '../src/modules/salary/salary.service.js';
import { applyForLeave, reviewLeaveStatus } from '../src/modules/leaves/leaves.service.js';
import { getStudentPerformance, listClassTests } from '../src/modules/academics/academics.service.js';

describe('Stage-2 Mobile Backend Endpoints & RBAC', () => {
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

  it('enforces staff-only salary slips isolation', async () => {
    await assert.rejects(
      () =>
        getMySalarySlips(
          { schoolId: 1, userId: 10, actorRoles: ['student'] },
          { findMySalarySlipsFromDb: async () => [] }
        ),
      { statusCode: 403 }
    );
    await assert.rejects(
      () =>
        getMySalarySlips(
          { schoolId: 1, userId: 11, actorRoles: ['parent'] },
          { findMySalarySlipsFromDb: async () => [] }
        ),
      { statusCode: 403 }
    );

    const slips = await getMySalarySlips(
      { schoolId: 1, userId: 12, actorRoles: ['teacher'] },
      { findMySalarySlipsFromDb: async () => [{ id: 1, net_paise: 4500000 }] }
    );
    assert.equal(slips.length, 1);
  });

  it('validates leave dates, parent-child ownership, and teacher review permissions', async () => {
    await assert.rejects(
      () =>
        applyForLeave(
          {
            schoolId: 1,
            actorUserId: 5,
            actorRoles: ['teacher'],
            leaveType: 'casual',
            startDate: '2026-12-10',
            endDate: '2026-12-09',
            reason: 'Personal work',
          },
          {}
        ),
      { statusCode: 400 }
    );

    await assert.rejects(
      () =>
        applyForLeave(
          {
            schoolId: 1,
            actorUserId: 5,
            actorRoles: ['parent'],
            leaveType: 'sick',
            startDate: '2026-12-10',
            endDate: '2026-12-11',
            reason: 'Fever',
            studentId: 999,
          },
          {
            resolveActorProfilesForLeave: async () => ({
              teacherId: null,
              staffId: null,
              studentId: null,
              parentStudentIds: [12],
            }),
          }
        ),
      { statusCode: 403 }
    );

    await assert.rejects(
      () =>
        reviewLeaveStatus(
          {
            schoolId: 1,
            leaveId: 1,
            status: 'approved',
            actorUserId: 22,
            actorRoles: ['teacher'],
          },
          {
            findLeaveById: async () => ({
              id: 1,
              school_id: 1,
              teacher_id: 8,
              student_id: null,
              applied_by_user_id: 99,
            }),
          }
        ),
      { statusCode: 403 }
    );
  });

  it('prevents cross-parent student performance & class test lookup', async () => {
    await assert.rejects(
      () =>
        getStudentPerformance(
          { schoolId: 1, studentId: 50, actorUserId: 99, actorRoles: ['parent'] },
          {
            findStudentWithActiveEnrollment: async () => ({ id: 50, user_id: null }),
            isUserParentOfStudent: async () => false,
          }
        ),
      { statusCode: 403 }
    );

    const tests = await listClassTests(
      { schoolId: 1, classId: 2, studentId: 50, actorUserId: 10, actorRoles: ['parent'] },
      {
        findStudentWithActiveEnrollment: async () => ({ id: 50, user_id: null }),
        isUserParentOfStudent: async () => true,
        findClassTestsWithScores: async ({ includeUnpublished }) => {
          assert.equal(includeUnpublished, false);
          return [{ id: 1, title: 'Unit Quiz 1' }];
        },
      }
    );
    assert.equal(tests.length, 1);
  });

  it('protects all Stage-2 HTTP endpoints behind authentication (401)', async () => {
    const endpoints = [
      ['GET', '/api/v1/schools/1/leaves'],
      ['GET', '/api/v1/schools/1/salary-slips/me'],
      ['GET', '/api/v1/schools/1/academics/exams'],
      ['GET', '/api/v1/schools/1/academics/class-subjects'],
      ['GET', '/api/v1/schools/1/academics/timetables/me'],
      ['GET', '/api/v1/schools/1/academics/class-tests'],
      ['GET', '/api/v1/schools/1/academics/projects'],
      ['GET', '/api/v1/schools/1/academics/students/1/performance'],
      ['GET', '/api/v1/schools/1/notifications/announcements'],
      ['POST', '/api/v1/me/deletion-request'],
    ];

    for (const [method, path] of endpoints) {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(method === 'POST' ? { body: JSON.stringify({}) } : {}),
      });
      assert.equal(res.status, 401, `${method} ${path} expected 401, got ${res.status}`);
    }
  });
});
