import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import {
  approveOnboardingApplication,
  rejectOnboardingApplication,
  submitOnboardingApplication,
  verifyOnboardingOtp,
} from '../src/modules/onboarding/onboarding.service.js';

describe('Feature 5: Approval-First Onboarding Workflow', () => {
  it('submits application in pending state with no Scholar/Employee ID generated', async () => {
    let savedArgs = null;
    const res = await submitOnboardingApplication(
      {
        schoolId: 1,
        applicantType: 'teacher',
        applicantName: '  Ramesh Verma  ',
        contactPhone: '98765-43210',
        contactEmail: 'Ramesh@School.in',
        payload: { qualification: 'M.Sc' },
        ipAddress: '127.0.0.1',
      },
      {
        schoolExists: async () => true,
        createApplicationTx: async (args) => {
          savedArgs = args;
          return {
            id: 12,
            school_id: 1,
            applicant_type: 'teacher',
            status: 'pending',
            otp_verified: false,
            docs_verified: false,
          };
        },
        issueOtp: async ({ identifier, purpose }) => {
          assert.equal(identifier, '+919876543210');
          assert.equal(purpose, 'onboarding');
          return { expiresInSeconds: 600 };
        },
      }
    );

    assert.equal(savedArgs.applicantName, 'Ramesh Verma');
    assert.equal(savedArgs.contactPhone, '+919876543210');
    assert.equal(savedArgs.contactEmail, 'ramesh@school.in');
    assert.equal(res.application.status, 'pending');
    assert.equal(res.generatedCode, undefined);
  });

  it('verifies OTP and transitions to verified when docs are already checked', async () => {
    const res = await verifyOnboardingOtp(
      { schoolId: 1, applicationId: 12, otp: '654321', ipAddress: '127.0.0.1' },
      {
        findApplicationById: async () => ({
          id: 12,
          school_id: 1,
          contact_phone: '+919876543210',
        }),
        verifyOtpBeforeConsume: async () => 99,
        markApplicationOtpVerifiedTx: async ({ otpId }) => {
          assert.equal(otpId, 99);
          return { id: 12, status: 'verified', otp_verified: true, docs_verified: true };
        },
      }
    );

    assert.equal(res.status, 'verified');
    assert.equal(res.otp_verified, true);
  });

  it('supports idempotent approval returning existing generatedCode without duplicating records', async () => {
    const first = await approveOnboardingApplication(
      { schoolId: 1, applicationId: 12, reviewerUserId: 1, ipAddress: '127.0.0.1' },
      {
        approveApplicationTx: async () => ({
          alreadyApproved: false,
          applicationId: 12,
          generatedCode: 'CHH-EMP-2026-0001',
          createdUserId: 10,
          createdProfileId: 5,
        }),
      }
    );
    const second = await approveOnboardingApplication(
      { schoolId: 1, applicationId: 12, reviewerUserId: 1, ipAddress: '127.0.0.1' },
      {
        approveApplicationTx: async () => ({
          alreadyApproved: true,
          applicationId: 12,
          generatedCode: 'CHH-EMP-2026-0001',
          createdUserId: 10,
          createdProfileId: 5,
        }),
      }
    );

    assert.equal(first.alreadyApproved, false);
    assert.equal(second.alreadyApproved, true);
    assert.equal(first.generatedCode, second.generatedCode);
  });

  it('stores rejection reason cleanly', async () => {
    const res = await rejectOnboardingApplication(
      {
        schoolId: 1,
        applicationId: 13,
        reviewerUserId: 1,
        rejectionReason: '  Missing birth certificate  ',
        ipAddress: '127.0.0.1',
      },
      {
        rejectApplicationTx: async ({ rejectionReason }) => ({
          id: 13,
          status: 'rejected',
          rejection_reason: rejectionReason,
        }),
      }
    );

    assert.equal(res.status, 'rejected');
    assert.equal(res.rejection_reason, 'Missing birth certificate');
  });
});

describe('Feature 5 HTTP validation & RBAC protection', () => {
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

  it('validates /apply payload with Zod (400) and blocks unauthenticated /approve (401)', async () => {
    const applyRes = await fetch(`${baseUrl}/api/v1/schools/1/onboarding/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicantType: 'student', applicantName: 'Aarav' }),
    });
    assert.equal(applyRes.status, 400);

    const approveRes = await fetch(`${baseUrl}/api/v1/schools/1/onboarding/12/approve`, {
      method: 'POST',
    });
    assert.equal(approveRes.status, 401);
  });
});
