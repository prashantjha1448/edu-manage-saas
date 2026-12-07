import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';
process.env.PLATFORM_JWT_SECRET =
  process.env.PLATFORM_JWT_SECRET || 'test-platform-secret-key-1234567890';
process.env.PLATFORM_JWT_REFRESH_SECRET =
  process.env.PLATFORM_JWT_REFRESH_SECRET || 'test-platform-refresh-secret-098765';

import bcrypt from 'bcrypt';
import app from '../src/app.js';
import {
  getMailerConfig,
  resetMailerTransport,
  sendBulkEmailsBatched,
  sendEmail,
  sendOtpEmail,
} from '../src/utils/mailer.js';
import { generateTotpSecret } from '../src/utils/totp.js';
import { getSmsConfig, sendOtpSms } from '../src/utils/sms.js';
import { issueOtp } from '../src/modules/otp/otp.service.js';
import { broadcastSchoolNotification } from '../src/modules/notifications/notifications.service.js';
import {
  inspectAdminInviteToken,
  loginWithPassword,
  requestSchoolAdminEmailOtp,
  requestSelfPasswordReset,
  verifySchoolAdminWeb2fa,
} from '../src/modules/auth/auth.service.js';
import {
  loginPlatformAdminWithPassword,
  requestPlatformEmailOtp,
  verifyPlatformAdmin2fa,
} from '../src/modules/platform/platform.service.js';
import {
  signPlatformMfaToken,
  signSchoolAdminMfaToken,
} from '../src/utils/jwt.js';

describe('Pluggable Mailer (Nodemailer Pooled SMTP / Resend / Console Fallback) & Email OTP', () => {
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
    resetMailerTransport();
    await new Promise((resolve) => server.close(resolve));
  });

  it('resolves console fallback when unconfigured, pooled SMTP when configured, and Resend HTTP when key present', async () => {
    const consoleCfg = getMailerConfig({});
    assert.equal(consoleCfg.provider, 'console');

    const consoleRes = await sendEmail(
      { to: 'teacher@school.edu.in', subject: 'Hello', text: 'Test' },
      { env: {} }
    );
    assert.deepEqual(consoleRes, {
      sent: false,
      mode: 'console',
      to: 'teacher@school.edu.in',
    });

    const smtpCfg = getMailerConfig({
      SMTP_HOST: 'email-smtp.ap-south-1.amazonaws.com',
      SMTP_PORT: '587',
      SMTP_USER: 'ses-user',
      SMTP_PASS: 'ses-pass',
      SMTP_POOL_MAX_CONNECTIONS: '15',
      SMTP_RATE_LIMIT: '30',
    });
    assert.equal(smtpCfg.provider, 'smtp');
    assert.equal(smtpCfg.smtp.maxConnections, 15);
    assert.equal(smtpCfg.smtp.rateLimit, 30);

    let transportCreates = 0;
    const sentPayloads = [];
    resetMailerTransport();
    const fakeCreateTransport = (opts) => {
      transportCreates += 1;
      assert.equal(opts.pool, true);
      assert.equal(opts.maxConnections, 15);
      return {
        sendMail: async (mail) => {
          sentPayloads.push(mail);
          return { messageId: `msg-${sentPayloads.length}` };
        },
        close: () => {},
      };
    };

    const r1 = await sendOtpEmail(
      { to: 'student@school.in', otp: '123456', purpose: 'mobile_login_2fa', recipientName: '<Riya>' },
      { env: { SMTP_HOST: 'smtp.ses.example', SMTP_PORT: '587', SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_POOL_MAX_CONNECTIONS: '15' }, createTransport: fakeCreateTransport }
    );
    const r2 = await sendOtpEmail(
      { to: 'parent@school.in', otp: '654321', purpose: 'onboarding', recipientName: 'Aman' },
      { env: { SMTP_HOST: 'smtp.ses.example', SMTP_PORT: '587', SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_POOL_MAX_CONNECTIONS: '15' }, createTransport: fakeCreateTransport }
    );
    assert.equal(transportCreates, 1);
    assert.equal(r1.sent, true);
    assert.equal(r1.mode, 'smtp');
    assert.equal(r2.messageId, 'msg-2');
    assert.ok(sentPayloads[0].html.includes('&lt;Riya&gt;'));
    assert.ok(sentPayloads[0].text.includes('123456'));

    const resendRes = await sendEmail(
      { to: 'admin@school.in', subject: 'Resend Test', text: 'Body' },
      {
        env: { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_test_123', EMAIL_FROM: 'noreply@schoolhub.in' },
        fetch: async (url, init) => {
          assert.equal(url, 'https://api.resend.com/emails');
          assert.equal(init.headers.Authorization, 'Bearer re_test_123');
          return { ok: true, json: async () => ({ id: 're_msg_99' }) };
        },
      }
    );
    assert.equal(resendRes.sent, true);
    assert.equal(resendRes.mode, 'resend');
    assert.equal(resendRes.messageId, 're_msg_99');
  });

  it('dispatches batched bulk emails with deduplication and per-recipient failure isolation', async () => {
    const delivered = [];
    const summary = await sendBulkEmailsBatched(
      {
        recipients: ['a@s.in', 'A@s.in', 'bad@s.in', 'b@s.in', 'not-an-email', 'c@s.in'],
        subject: 'Holiday Notice',
        text: 'School closed tomorrow.',
        batchSize: 2,
      },
      {
        sendEmail: async ({ to }) => {
          if (to === 'bad@s.in') throw new Error('Mailbox rejected');
          delivered.push(to);
          return { sent: true, to };
        },
      }
    );
    assert.equal(summary.total, 4);
    assert.equal(summary.sent, 3);
    assert.equal(summary.failed, 1);
    assert.deepEqual(delivered, ['a@s.in', 'b@s.in', 'c@s.in']);
  });

  it('wires issueOtp and channel=email broadcastSchoolNotification through the mailer', async () => {
    let mailedOtp = null;
    const otpOut = await issueOtp(
      {
        identifier: '+919876543210',
        purpose: 'mobile_login_2fa',
        recipientName: 'Teacher One',
        deliveryEmail: 'teacher@school.edu.in',
      },
      {
        createOtpRecord: async () => {},
        sendOtpEmail: async (payload) => {
          mailedOtp = payload;
          return { sent: true, mode: 'smtp' };
        },
      }
    );
    assert.equal(otpOut.emailDelivery.sent, true);
    assert.equal(mailedOtp.to, 'teacher@school.edu.in');
    assert.match(mailedOtp.otp, /^\d{6}$/);

    let bulkPayload = null;
    const notifOut = await broadcastSchoolNotification(
      {
        schoolId: 1,
        title: 'Exam Dates Released',
        body: 'Check portal timetable.',
        channel: 'email',
        targetRoles: ['parent', 'teacher'],
      },
      {
        isMongoReady: () => true,
        findSchoolUsersByRoles: async () => [11, 12],
        createNotificationsMany: async () => {},
        findSchoolUserEmailsByRoles: async () => ['p1@school.in', 't1@school.in'],
        sendBulkEmailsBatched: async (args) => {
          bulkPayload = args;
          return { total: 2, sent: 2, failed: 0, skipped: 0 };
        },
      }
    );
    assert.equal(notifOut.sentCount, 2);
    assert.equal(notifOut.emailSummary.sent, 2);
    assert.deepEqual(bulkPayload.recipients, ['p1@school.in', 't1@school.in']);
  });

  it('supports Email OTP 2FA requests & verification for both Super Admin and School Admin', async () => {
    const pMfa = signPlatformMfaToken({ platformAdminId: 501 });
    let issuedPlatformOtp = null;
    const pOtpRes = await requestPlatformEmailOtp(
      { mfaToken: pMfa },
      {
        findPlatformAdminById: async () => ({
          id: 501,
          name: 'Platform Owner',
          email: 'owner@schoolhub.example',
          is_active: true,
        }),
        issueOtp: async (args) => {
          issuedPlatformOtp = args;
          return { expiresInSeconds: 600, emailDelivery: { sent: true, mode: 'smtp' }, devOtp: '246810' };
        },
      }
    );
    assert.equal(pOtpRes.sent, true);
    assert.equal(pOtpRes.maskedEmail, 'ow***@schoolhub.example');
    assert.equal(issuedPlatformOtp.purpose, 'platform_login_2fa');

    const pVerified = await verifyPlatformAdmin2fa(
      { mfaToken: pMfa, emailOtp: '246810', userAgent: 'test', ipAddress: '127.0.0.1' },
      {
        findPlatformAdminById: async () => ({
          id: 501,
          name: 'Platform Owner',
          email: 'owner@schoolhub.example',
          role: 'owner',
          is_active: true,
        }),
        verifyOtpBeforeConsume: async ({ identifier, purpose, otp }) => {
          assert.equal(identifier, 'owner@schoolhub.example');
          assert.equal(purpose, 'platform_login_2fa');
          assert.equal(otp, '246810');
          return 90;
        },
        consumeVerifiedOtp: async () => {},
        updatePlatformAdminLastLogin: async () => {},
        savePlatformRefreshToken: async () => {},
      }
    );
    assert.ok(pVerified.accessToken);

    const sMfa = signSchoolAdminMfaToken({ userId: 601, setupRequired: false });
    const sOtpRes = await requestSchoolAdminEmailOtp(
      { mfaToken: sMfa },
      {
        findUserById: async () => ({
          id: 601,
          name: 'Principal',
          email: 'principal@dps.edu.in',
          is_active: true,
        }),
        issueOtp: async () => ({
          expiresInSeconds: 600,
          emailDelivery: { sent: true, mode: 'smtp' },
          devOtp: '135791',
        }),
      }
    );
    assert.equal(sOtpRes.sent, true);
    assert.equal(sOtpRes.maskedEmail, 'pr***@dps.edu.in');

    const sVerified = await verifySchoolAdminWeb2fa(
      { mfaToken: sMfa, emailOtp: '135791', userAgent: 'test', ipAddress: '127.0.0.1' },
      {
        findUserById: async () => ({
          id: 601,
          name: 'Principal',
          email: 'principal@dps.edu.in',
          is_active: true,
        }),
        verifyOtpBeforeConsume: async ({ identifier, purpose, otp }) => {
          assert.equal(identifier, 'principal@dps.edu.in');
          assert.equal(purpose, 'school_admin_login_2fa');
          assert.equal(otp, '135791');
          return 91;
        },
        consumeVerifiedOtp: async () => {},
        findUserSchoolRoles: async () => [{ school_id: 1, role: 'admin' }],
        saveRefreshToken: async () => {},
      }
    );
    assert.ok(sVerified.accessToken);

    // HTTP validation on both email-otp endpoints
    const pBad = await fetch(`${baseUrl}/api/v1/platform/auth/email-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(pBad.status, 400);

    const sBad = await fetch(`${baseUrl}/api/v1/auth/admin/email-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mfaToken: 'forged-token' }),
    });
    assert.equal(sBad.status, 401);
  });

  it('exposes dev OTP/TOTP/reset codes in non-production and omits ALL dev hints in production', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevBypass = process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS;
    const passwordHash = await bcrypt.hash('StrongPass123!', 4);
    const totpSecret = generateTotpSecret();
    const noopLockout = {
      assertNotLocked: async () => {},
      recordFailure: async () => {},
      clearFailures: async () => {},
    };
    const inviteRecord = {
      id: 99,
      school_id: 1,
      school_name: 'Delhi Public School',
      school_code: 'DPS01',
      name: 'New Admin',
      email: 'newadmin@dps.edu.in',
      designation: 'Vice Principal',
      is_primary_admin: false,
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      revoked_at: null,
      consumed_at: null,
      totp_secret: totpSecret,
      invited_user_id: 701,
    };

    try {
      process.env.NODE_ENV = 'development';
      delete process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS;

      const schoolDev = await loginWithPassword(
        { identifier: 'principal@dps.edu.in', password: 'StrongPass123!', clientType: 'web' },
        {
          loginLockout: noopLockout,
          findUserByEmail: async () => ({
            id: 601,
            name: 'Principal',
            email: 'principal@dps.edu.in',
            is_active: true,
            password_hash: passwordHash,
            totp_enabled: true,
            must_setup_2fa: false,
            totp_secret: totpSecret,
          }),
          findUserSchoolRoles: async () => [{ school_id: 1, role: 'admin' }],
        }
      );
      assert.equal(schoolDev.requires2fa, true);
      assert.match(schoolDev.devTotpCode, /^\d{6}$/);

      const platformDev = await loginPlatformAdminWithPassword(
        { email: 'owner@schoolhub.example', password: 'StrongPass123!' },
        {
          loginLockout: noopLockout,
          findPlatformAdminByEmail: async () => ({
            id: 501,
            name: 'Owner',
            email: 'owner@schoolhub.example',
            is_active: true,
            password_hash: passwordHash,
            totp_secret: null,
          }),
          setPlatformAdminTotpSecret: async () => {},
        }
      );
      assert.equal(platformDev.requires2fa, true);
      assert.match(platformDev.devTotpCode, /^\d{6}$/);
      assert.ok(platformDev.otpauthUri);

      const inviteDev = await inspectAdminInviteToken('a'.repeat(48), {
        findActiveInvitationByHash: async () => inviteRecord,
      });
      assert.match(inviteDev.devTotpCode, /^\d{6}$/);

      const otpDev = await issueOtp(
        { identifier: 'student@dps.edu.in', purpose: 'email_verify', deliveryEmail: 'student@dps.edu.in' },
        {
          createOtpRecord: async () => ({ id: 1 }),
          sendOtpEmail: async () => ({ sent: true, mode: 'smtp' }),
        }
      );
      assert.match(otpDev.devOtp, /^\d{6}$/);

      const resetDev = await requestSelfPasswordReset(
        { email: 'teacher@dps.edu.in', ipAddress: '127.0.0.1' },
        {
          findUserByEmail: async () => ({ id: 77, name: 'Teacher', email: 'teacher@dps.edu.in', is_active: true }),
          savePasswordResetTokenTx: async () => {},
          sendPasswordResetEmail: async () => ({ sent: true, mode: 'smtp' }),
        }
      );
      assert.ok(resetDev.devResetToken);

      // Production mode: every dev preview field and bypass MUST be absent
      process.env.NODE_ENV = 'production';
      process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS = 'true';

      const schoolProd = await loginWithPassword(
        { identifier: 'principal@dps.edu.in', password: 'StrongPass123!', clientType: 'web' },
        {
          loginLockout: noopLockout,
          findUserByEmail: async () => ({
            id: 601,
            name: 'Principal',
            email: 'principal@dps.edu.in',
            is_active: true,
            password_hash: passwordHash,
            totp_enabled: true,
            must_setup_2fa: false,
            totp_secret: totpSecret,
          }),
          findUserSchoolRoles: async () => [{ school_id: 1, role: 'admin' }],
        }
      );
      assert.equal(schoolProd.requires2fa, true);
      assert.equal('devTotpCode' in schoolProd, false);

      const platformProd = await loginPlatformAdminWithPassword(
        { email: 'owner@schoolhub.example', password: 'StrongPass123!' },
        {
          loginLockout: noopLockout,
          findPlatformAdminByEmail: async () => ({
            id: 501,
            name: 'Owner',
            email: 'owner@schoolhub.example',
            is_active: true,
            password_hash: passwordHash,
            totp_secret: null,
          }),
          setPlatformAdminTotpSecret: async () => {},
        }
      );
      assert.equal(platformProd.requires2fa, true);
      assert.equal('devBypass' in platformProd, false);
      assert.equal('devTotpCode' in platformProd, false);
      assert.equal('otpauthUri' in platformProd, false);

      const inviteProd = await inspectAdminInviteToken('a'.repeat(48), {
        findActiveInvitationByHash: async () => inviteRecord,
      });
      assert.equal('devTotpCode' in inviteProd, false);

      const otpProd = await issueOtp(
        { identifier: 'student@dps.edu.in', purpose: 'email_verify', deliveryEmail: 'student@dps.edu.in' },
        {
          createOtpRecord: async () => ({ id: 2 }),
          sendOtpEmail: async () => ({ sent: true, mode: 'smtp' }),
        }
      );
      assert.equal('devOtp' in otpProd, false);

      const resetProd = await requestSelfPasswordReset(
        { email: 'teacher@dps.edu.in', ipAddress: '127.0.0.1' },
        {
          findUserByEmail: async () => ({ id: 77, name: 'Teacher', email: 'teacher@dps.edu.in', is_active: true }),
          savePasswordResetTokenTx: async () => {},
          sendPasswordResetEmail: async () => ({ sent: true, mode: 'smtp' }),
        }
      );
      assert.equal('devResetToken' in resetProd, false);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevBypass === undefined) {
        delete process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS;
      } else {
        process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS = prevBypass;
      }
    }
  });

  it('supports SMS OTP console fallback, Twilio/MSG91 provider resolution, and phone-only issueOtp routing', async () => {
    assert.equal(getSmsConfig({}).provider, 'console');
    assert.equal(
      getSmsConfig({ MSG91_AUTH_KEY: 'key', MSG91_TEMPLATE_ID: 'tpl' }).provider,
      'msg91'
    );
    assert.equal(
      getSmsConfig({ TWILIO_ACCOUNT_SID: 'AC123', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_NUMBER: '+15005550006' }).provider,
      'twilio'
    );

    const consoleSms = await sendOtpSms({ to: '+919876543210', otp: '123456', purpose: 'onboarding' }, { env: {} });
    assert.deepEqual(consoleSms, { sent: false, mode: 'console', to: '+919876543210' });

    let calledUrl = '';
    const twilioSms = await sendOtpSms(
      { to: '9876543210', otp: '654321', purpose: 'onboarding' },
      {
        env: { TWILIO_ACCOUNT_SID: 'AC123', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_NUMBER: '+15005550006' },
        fetch: async (url) => {
          calledUrl = url;
          return { ok: true, status: 201 };
        },
      }
    );
    assert.equal(twilioSms.sent, true);
    assert.equal(twilioSms.mode, 'twilio');
    assert.match(calledUrl, /AC123\/Messages\.json$/);

    const issuedPhoneOtp = await issueOtp(
      { identifier: '+919876543210', purpose: 'onboarding' },
      {
        createOtpRecord: async () => ({ id: 99 }),
        sendOtpSms: async ({ to }) => ({ sent: true, mode: 'mock-sms', to }),
      }
    );
    assert.equal(issuedPhoneOtp.smsDelivery.sent, true);
    assert.equal(issuedPhoneOtp.smsDelivery.mode, 'mock-sms');
  });
});
