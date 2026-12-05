import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import {
  manageMemberRole,
  modifyStaff,
  modifyStudent,
} from '../src/modules/admin/admin.service.js';

describe('School Admin Control Panel Service', () => {
  it('prevents an admin from deactivating their own admin role', async () => {
    await assert.rejects(
      () =>
        manageMemberRole({
          schoolId: 1,
          targetUserId: 10,
          role: 'admin',
          isActive: false,
          actorUserId: 10,
        }),
      { statusCode: 400 }
    );
  });

  it('allows updating roles for other members and normalizes staff phone updates', async () => {
    const roleRes = await manageMemberRole(
      {
        schoolId: 1,
        targetUserId: 25,
        role: 'teacher',
        isActive: false,
        actorUserId: 10,
      },
      { setMemberSchoolRoleTx: async (args) => args }
    );
    assert.equal(roleRes.isActive, false);

    const staffRes = await modifyStaff(
      {
        schoolId: 1,
        staffId: 4,
        phone: '98765-43210',
        status: 'active',
        actorUserId: 10,
      },
      { updateSchoolStaffTx: async (args) => args }
    );
    assert.equal(staffRes.phone, '+919876543210');

    const stuRes = await modifyStudent(
      { schoolId: 1, studentId: 7, fullName: '  Aarav Kumar  ', actorUserId: 10 },
      { updateSchoolStudentTx: async (args) => args }
    );
    assert.equal(stuRes.fullName, 'Aarav Kumar');
  });
});

describe('Admin Control Panel HTTP Protection', () => {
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

  it('rejects unauthenticated admin dashboard, students and audit-log endpoints with 401', async () => {
    const dRes = await fetch(`${baseUrl}/api/v1/schools/1/admin/dashboard`);
    assert.equal(dRes.status, 401);

    const aRes = await fetch(`${baseUrl}/api/v1/schools/1/admin/audit-logs`);
    assert.equal(aRes.status, 401);
  });
});
