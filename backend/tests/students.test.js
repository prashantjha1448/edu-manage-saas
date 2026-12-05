import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import {
  evaluateEligibility,
  promoteStudent,
  requestStudentActivationOtp,
  verifyAndActivateStudentLogin,
} from '../src/modules/students/students.service.js';

const baseClass4Student = {
  id: 10,
  school_id: 1,
  user_id: null,
  scholar_number: 'CHH-101',
  full_name: 'Aarav Sharma',
  student_status: 'active',
  enrollment_id: 50,
  academic_year_id: 1,
  class_id: 4,
  class_name: 'Class 4',
  allow_student_login: false,
  academic_year_name: '2025-26',
};

const baseClass5Student = {
  ...baseClass4Student,
  enrollment_id: 51,
  academic_year_id: 2,
  class_id: 5,
  class_name: 'Class 5',
  allow_student_login: true,
  academic_year_name: '2026-27',
};

describe('Feature 3: Class-Based Student Login Eligibility', () => {
  it('blocks Nursery to Class 4 students from independent login', () => {
    const res = evaluateEligibility(baseClass4Student);
    assert.equal(res.eligible, false);
    assert.equal(res.hasActivatedLogin, false);
  });

  it('allows Class 5 to Class 12 students without overwriting active state', () => {
    const res = evaluateEligibility(baseClass5Student);
    assert.equal(res.eligible, true);
    assert.equal(res.hasActivatedLogin, false);
  });

  it('rejects OTP request for Class 4 student with 403', async () => {
    await assert.rejects(
      () =>
        requestStudentActivationOtp(
          {
            schoolId: 1,
            studentId: 10,
            phone: '9876543210',
            actorUserId: 2,
            actorRoles: ['admin'],
          },
          {
            findStudentWithActiveEnrollment: async () => baseClass4Student,
            isUserParentOfStudent: async () => false,
            findUserByPhone: async () => null,
            issueOtp: async () => ({ expiresInSeconds: 600 }),
          }
        ),
      { statusCode: 403 }
    );
  });

  it('rejects unrelated parent trying to activate a Class 5 student', async () => {
    await assert.rejects(
      () =>
        requestStudentActivationOtp(
          {
            schoolId: 1,
            studentId: 10,
            phone: '9876543210',
            actorUserId: 99,
            actorRoles: ['parent'],
          },
          {
            findStudentWithActiveEnrollment: async () => baseClass5Student,
            isUserParentOfStudent: async () => false,
            findUserByPhone: async () => null,
            issueOtp: async () => ({ expiresInSeconds: 600 }),
          }
        ),
      { statusCode: 403 }
    );
  });

  it('promotes Class 4 -> Class 5 and enables eligibility without auto-creating credentials', async () => {
    const result = await promoteStudent(
      {
        schoolId: 1,
        studentId: 10,
        targetAcademicYearId: 2,
        targetClassId: 5,
        targetSectionId: 12,
        rollNumber: 3,
        outcomeStatus: 'promoted',
      },
      {
        promoteStudentEnrollmentTx: async () => ({
          enrollment: { id: 51, class_id: 5, status: 'active' },
          targetClass: { id: 5, name: 'Class 5', allow_student_login: true },
          targetAcademicYear: { id: 2, name: '2026-27' },
        }),
        findStudentWithActiveEnrollment: async () => baseClass5Student,
      }
    );

    assert.equal(result.loginEligibility.eligible, true);
    assert.equal(result.loginEligibility.hasActivatedLogin, false);
  });

  it('activates Class 5 student login only after OTP verification and hashes password', async () => {
    let capturedTxArgs = null;

    const res = await verifyAndActivateStudentLogin(
      {
        schoolId: 1,
        studentId: 10,
        phone: '98765-43210',
        otp: '123456',
        password: 'StrongPassword123',
        actorUserId: 7,
        actorRoles: ['parent'],
      },
      {
        findStudentWithActiveEnrollment: async () => baseClass5Student,
        isUserParentOfStudent: async () => true,
        findUserByPhone: async () => null,
        verifyOtpBeforeConsume: async ({ identifier, purpose }) => {
          assert.equal(identifier, '+919876543210');
          assert.equal(purpose, 'student_phone_verify');
          return 777;
        },
        activateStudentAccountTx: async (args) => {
          capturedTxArgs = args;
          return { id: 88, name: 'Aarav Sharma', phone: args.phone, is_active: true };
        },
      }
    );

    assert.equal(res.role, 'student');
    assert.equal(capturedTxArgs.otpId, 777);
    assert.equal(capturedTxArgs.phone, '+919876543210');
    assert.notEqual(capturedTxArgs.passwordHash, 'StrongPassword123');
    assert.ok(capturedTxArgs.passwordHash.startsWith('$2'));
  });

  it('rejects duplicate activation if student already has user_id', async () => {
    await assert.rejects(
      () =>
        requestStudentActivationOtp(
          {
            schoolId: 1,
            studentId: 10,
            phone: '9876543210',
            actorUserId: 2,
            actorRoles: ['admin'],
          },
          {
            findStudentWithActiveEnrollment: async () => ({
              ...baseClass5Student,
              user_id: 88,
            }),
            isUserParentOfStudent: async () => false,
            findUserByPhone: async () => null,
            issueOtp: async () => ({ expiresInSeconds: 600 }),
          }
        ),
      { statusCode: 409 }
    );
  });
});

describe('Feature 3 HTTP route protection', () => {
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

  it('blocks unauthenticated eligibility & promote requests with 401', async () => {
    const eligRes = await fetch(`${baseUrl}/api/v1/schools/1/students/10/login-eligibility`);
    assert.equal(eligRes.status, 401);

    const promoteRes = await fetch(`${baseUrl}/api/v1/schools/1/students/10/promote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetAcademicYearId: 2, targetClassId: 5 }),
    });
    assert.equal(promoteRes.status, 401);
  });
});
