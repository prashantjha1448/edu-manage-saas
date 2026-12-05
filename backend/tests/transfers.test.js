import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import {
  buildTransferableSnapshot,
  getTransferDetails,
  importConsentedTransfer,
  initiateTransfer,
  verifyAndGrantTransferConsent,
} from '../src/modules/transfers/transfers.service.js';

const mockSourceStudent = {
  id: 101,
  school_id: 1,
  user_id: null,
  scholar_number: 'CHH-101',
  full_name: 'Aarav Sharma',
  dob: '2015-04-12',
  gender: 'male',
  status: 'active',
  school_name: 'CHH Public School',
  school_code: 'CHH',
  last_class_name: 'Class 4',
  academic_year_name: '2025-26',
  // Simulated private fields that must NEVER leak in snapshot:
  attendance_summary: '92%',
  fee_dues: 5000,
  disciplinary_remarks: 'Internal note',
};

describe('Feature 4: Secure Student Transfer', () => {
  it('buildTransferableSnapshot strips private records and keeps only allowlisted fields', () => {
    const snapshot = buildTransferableSnapshot(mockSourceStudent);

    assert.deepEqual(Object.keys(snapshot).sort(), [
      'academicYearName',
      'dob',
      'fullName',
      'gender',
      'lastClassName',
      'previousSchoolCode',
      'previousSchoolName',
    ]);
    assert.equal(snapshot.attendance_summary, undefined);
    assert.equal(snapshot.fee_dues, undefined);
    assert.equal(snapshot.disciplinary_remarks, undefined);
  });

  it('blocks initiating transfer within the same school', async () => {
    await assert.rejects(
      () =>
        initiateTransfer(
          {
            targetSchoolId: 1,
            sourceSchoolCode: 'CHH',
            scholarNumber: 'CHH-101',
            dob: '2015-04-12',
            initiatedBy: 5,
            ipAddress: '127.0.0.1',
          },
          {
            findTransferableStudentByCode: async () => mockSourceStudent,
          }
        ),
      { statusCode: 400 }
    );
  });

  it('initiates transfer without returning student profile before OTP consent', async () => {
    const res = await initiateTransfer(
      {
        targetSchoolId: 2,
        sourceSchoolCode: 'CHH',
        scholarNumber: 'CHH-101',
        dob: '2015-04-12',
        initiatedBy: 5,
        ipAddress: '127.0.0.1',
      },
      {
        findTransferableStudentByCode: async () => mockSourceStudent,
        findAuthorizedConsentContact: async () => ({
          user_id: 10,
          contact_identifier: '+919876543210',
          phone: '+919876543210',
        }),
        createTransferRequest: async () => ({
          id: 300,
          source_school_id: 1,
          target_school_id: 2,
          status: 'requested',
        }),
        issueOtp: async ({ purpose }) => {
          assert.equal(purpose, 'transfer_consent');
          return { expiresInSeconds: 600 };
        },
      }
    );

    assert.equal(res.transferId, 300);
    assert.equal(res.status, 'requested');
    assert.equal(res.fullName, undefined);
    assert.equal(res.sharedSnapshot, undefined);
  });

  it('hides snapshot in getTransferDetails when consent is not granted yet', async () => {
    let auditCalled = false;
    const details = await getTransferDetails(
      { transferId: 300, targetSchoolId: 2, actorUserId: 5, ipAddress: '127.0.0.1' },
      {
        findTransferById: async () => ({
          id: 300,
          target_school_id: 2,
          status: 'requested',
          otp_verified: false,
          shared_snapshot: null,
          created_at: new Date(),
        }),
        recordAuditLog: async () => {
          auditCalled = true;
        },
      }
    );

    assert.equal(details.otpVerified, false);
    assert.equal(details.sharedSnapshot, null);
    assert.equal(auditCalled, false);
  });

  it('allows School A parent to verify OTP & grant consent and rejects unauthorized users', async () => {
    const transferRecord = {
      id: 300,
      source_school_id: 1,
      source_student_id: 101,
      target_school_id: 2,
      status: 'requested',
      full_name: 'Aarav Sharma',
      dob: '2015-04-12',
      gender: 'male',
      source_school_name: 'CHH Public School',
      source_school_code: 'CHH',
      last_class_name: 'Class 4',
      academic_year_name: '2025-26',
    };

    await assert.rejects(
      () =>
        verifyAndGrantTransferConsent(
          {
            transferId: 300,
            targetSchoolId: 2,
            otp: '123456',
            consentAccepted: true,
            actorUserId: 999,
            ipAddress: '127.0.0.1',
          },
          {
            findTransferById: async () => transferRecord,
            findUserRolesInSchool: async () => [],
            isAuthorizedTransferSigner: async () => false,
          }
        ),
      { statusCode: 403 }
    );

    const granted = await verifyAndGrantTransferConsent(
      {
        transferId: 300,
        targetSchoolId: 2,
        otp: '123456',
        consentAccepted: true,
        actorUserId: 10,
        ipAddress: '127.0.0.1',
      },
      {
        findTransferById: async () => transferRecord,
        findUserRolesInSchool: async () => [],
        isAuthorizedTransferSigner: async () => true,
        findAuthorizedConsentContact: async () => ({
          user_id: 10,
          contact_identifier: '+919876543210',
        }),
        verifyOtpBeforeConsume: async () => 501,
        grantTransferConsentTx: async ({ consentedByUserId, sharedSnapshot }) => ({
          id: 300,
          status: 'consented',
          otp_verified: true,
          consentedByUserId,
          shared_snapshot: sharedSnapshot,
        }),
      }
    );

    assert.equal(granted.status, 'consented');
    assert.equal(granted.otp_verified, true);
    assert.equal(granted.consentedByUserId, 10);
    assert.equal(granted.shared_snapshot.previousSchoolCode, 'CHH');
  });

  it('normalizes phone and imports consented transfer into School B application', async () => {
    let txArgs = null;
    const imported = await importConsentedTransfer(
      {
        transferId: 300,
        targetSchoolId: 2,
        actorUserId: 5,
        contactPhone: '9876543210',
        ipAddress: '127.0.0.1',
      },
      {
        importConsentedTransferTx: async (args) => {
          txArgs = args;
          return { transferId: 300, status: 'imported', application: { id: 44, status: 'pending' } };
        },
      }
    );

    assert.equal(txArgs.contactPhone, '+919876543210');
    assert.equal(imported.status, 'imported');
    assert.equal(imported.application.status, 'pending');
  });
});

describe('Feature 4 HTTP route protection', () => {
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

  it('rejects unauthenticated transfer endpoints with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/schools/2/transfers/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 401);
  });
});
