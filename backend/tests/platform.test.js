import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import bcrypt from 'bcrypt';
import express from 'express';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';
process.env.PLATFORM_JWT_SECRET =
  process.env.PLATFORM_JWT_SECRET || 'test-platform-secret-key-1234567890';
process.env.PLATFORM_JWT_REFRESH_SECRET =
  process.env.PLATFORM_JWT_REFRESH_SECRET || 'test-platform-refresh-secret-098765';

import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import {
  createAuthenticatePlatformAdmin,
  hasPlatformPermission,
  requirePlatformPermission,
} from '../src/middlewares/platformAuth.middleware.js';
import {
  computeEffectiveModules,
  createRequireActiveLicense,
  createRequireFeature,
  evaluateLicenseRecord,
  evaluateSeatLimit,
} from '../src/middlewares/license.middleware.js';
import {
  addTicketMessageForPlatform,
  assignSchoolAccountManager,
  createAnnouncementForPlatform,
  createPlatformStaffMember,
  createSupportTicket,
  exportSchoolDataForPlatform,
  getPlatformAnalyticsOverview,
  getSchoolAuditAndActivityLogs,
  getSchoolFullDetails,
  getSupportSchoolView,
  issuePurchaseRefund,
  listPlatformNotifications,
  loginPlatformAdminWithPassword,
  modifySupportTicket,
  provisionSchoolFromInquiry,
  recordSchoolPurchase,
  saveSystemSettings,
  searchPlatform,
  submitSchoolInquiry,
  updatePlatformStaffMember,
  updateSchoolProfileForPlatform,
  verifyPlatformAdmin2fa,
} from '../src/modules/platform/platform.service.js';
import {
  buildPlatformNotificationItems,
  computeNormalizedMrrPaise,
  escapeLikePattern,
} from '../src/modules/platform/platform.repository.js';
import { computeVerificationReadiness } from '../src/modules/platform/platform.onboarding.repository.js';
import { computeDueReminderWindow } from '../src/modules/platform/platform.licensing.repository.js';
import {
  generateCryptographicInviteToken,
  hashSha256Token,
} from '../src/modules/platform/platform.invitations.repository.js';
import { computeGstBreakdown } from '../src/modules/platform/platform.system.repository.js';
import {
  acceptAdminInvite,
  confirmSelfPasswordReset,
  inspectAdminInviteToken,
  loginWithPassword,
  requestSelfPasswordReset,
  verifySchoolAdminWeb2fa,
} from '../src/modules/auth/auth.service.js';
import {
  completeApplicationSchema,
  createAnnouncementSchema,
  createApplicationSchema,
  createPlanSchema,
  createPlatformSchoolSchema,
  createPlatformStaffSchema,
  createSchoolAdminSchema,
  globalSearchQuerySchema,
  issueRefundSchema,
  licenseLifecycleSchema,
  provisionInquirySchema,
  registerPrivateDocumentSchema,
  ticketMessageSchema,
  updatePlatformSchoolSchema,
  updatePlatformSettingsSchema,
} from '../src/modules/platform/platform.schema.js';
import {
  assertAllowedPrivateDocument,
  createShortLivedPrivateDocumentUrl,
  verifyLocalPrivateDocumentToken,
} from '../src/utils/cloudinary.js';
import {
  signAccessToken,
  signPlatformAccessToken,
  verifyAccessToken,
  verifyPlatformAccessToken,
} from '../src/utils/jwt.js';
import { generateTotpCode, generateTotpSecret, verifyTotpCode } from '../src/utils/totp.js';

describe('R1 Platform Layer, Audience Isolation, 2FA, Licenses & Audited Support', () => {
  let server;
  let baseUrl;
  let guardServer;
  let guardBaseUrl;

  const mockLicenses = new Map();
  let lastCacheTtl = null;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const gApp = express();
    const authPlatformMw = createAuthenticatePlatformAdmin({
      findPlatformAdminById: async (id) =>
        id === 7
          ? { id: 7, name: 'Owner', email: 'owner@schoolhub.example', is_active: true }
          : null,
      verifyPlatformAccessToken,
    });

    const licenseMw = createRequireActiveLicense({
      fetchSchoolLicenseFromDb: async (schoolId) => mockLicenses.get(schoolId) || null,
      cacheAside: async ({ ttlSeconds, fetcher }) => {
        lastCacheTtl = ttlSeconds;
        return fetcher();
      },
    });
    const featureMw = createRequireFeature(licenseMw);

    gApp.get('/platform/protected', authPlatformMw, (req, res) => {
      res.json({ success: true, adminId: req.platformAdmin.id });
    });

    gApp.get('/schools/:schoolId/data', licenseMw, (req, res) => {
      res.json({ success: true, schoolId: req.params.schoolId });
    });

    gApp.get(
      '/schools/:schoolId/transport',
      licenseMw,
      featureMw('transport'),
      (_req, res) => res.json({ success: true })
    );

    gApp.use(errorHandler);

    await new Promise((resolve) => {
      guardServer = gApp.listen(0, () => {
        guardBaseUrl = `http://127.0.0.1:${guardServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => guardServer.close(resolve));
  });

  it('enforces mandatory TOTP 2FA for platform admin login and strictly isolates JWT audiences/secrets', async () => {
    const secret = generateTotpSecret();
    const passwordHash = await bcrypt.hash('PlatformPass@123', 4);
    const adminRow = {
      id: 7,
      name: 'Platform Owner',
      email: 'owner@schoolhub.example',
      password_hash: passwordHash,
      totp_secret: secret,
      totp_enabled: true,
      is_active: true,
    };

    const refreshStore = [];
    const deps = {
      findPlatformAdminByEmail: async (email) =>
        email === adminRow.email ? adminRow : null,
      findPlatformAdminById: async (id) => (id === 7 ? adminRow : null),
      setPlatformAdminTotpSecret: async () => {},
      updatePlatformAdminLastLogin: async () => {},
      savePlatformRefreshToken: async (entry) => refreshStore.push(entry),
    };

    // 1. Password login must return MFA challenge ONLY when bypass disabled
    const savedBypass = process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS;
    process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS = 'false';
    const challenge = await loginPlatformAdminWithPassword(
      { email: 'owner@schoolhub.example', password: 'PlatformPass@123' },
      deps
    );
    if (savedBypass === undefined) {
      delete process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS;
    } else {
      process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS = savedBypass;
    }
    assert.equal(challenge.requires2fa, true);
    assert.ok(challenge.mfaToken);
    assert.equal(challenge.accessToken, undefined);

    // 2. Wrong TOTP code fails with 401
    await assert.rejects(
      () =>
        verifyPlatformAdmin2fa(
          { mfaToken: challenge.mfaToken, totpCode: '000000' },
          deps
        ),
      { statusCode: 401 }
    );

    // 3. Valid TOTP succeeds and issues platform token with audience='platform-admin'
    const validCode = generateTotpCode(secret);
    const session = await verifyPlatformAdmin2fa(
      { mfaToken: challenge.mfaToken, totpCode: validCode },
      deps
    );
    assert.ok(session.accessToken);
    assert.equal(refreshStore.length, 1);

    const decodedPlatform = verifyPlatformAccessToken(session.accessToken);
    assert.equal(decodedPlatform.platformAdminId, 7);
    assert.equal(decodedPlatform.mfaVerified, true);

    // 4. Cross-token isolation: platform token MUST fail on school verifier & school token MUST fail on platform verifier
    assert.throws(() => verifyAccessToken(session.accessToken), { statusCode: 401 });
    const schoolToken = signAccessToken({ userId: 1, clientType: 'web' });
    assert.throws(() => verifyPlatformAccessToken(schoolToken), { statusCode: 401 });

    // HTTP check: school token on /platform/protected -> 401; platform token on /api/v1/auth/me -> 401; unverified mfa -> 403
    const schoolOnPlatform = await fetch(`${guardBaseUrl}/platform/protected`, {
      headers: { Authorization: `Bearer ${schoolToken}` },
    });
    assert.equal(schoolOnPlatform.status, 401);

    const platformOnSchool = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    assert.equal(platformOnSchool.status, 401);

    const unverifiedMfaToken = signPlatformAccessToken({
      platformAdminId: 7,
      mfaVerified: false,
    });
    const unverifiedRes = await fetch(`${guardBaseUrl}/platform/protected`, {
      headers: { Authorization: `Bearer ${unverifiedMfaToken}` },
    });
    assert.equal(unverifiedRes.status, 403);

    const validRes = await fetch(`${guardBaseUrl}/platform/protected`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    assert.equal(validRes.status, 200);

    // 5. Dev-only 2FA bypass works in development/test when flag enabled, and is STRICTLY BLOCKED in production
    const prevNodeEnv = process.env.NODE_ENV;
    const prevBypass = process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS;
    try {
      process.env.NODE_ENV = 'development';
      process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS = 'true';
      const devSession = await loginPlatformAdminWithPassword(
        { email: 'owner@schoolhub.example', password: 'PlatformPass@123' },
        deps
      );
      assert.equal(devSession.requires2fa, false);
      assert.equal(devSession.devBypass, true);
      assert.ok(devSession.accessToken);
      assert.equal(verifyPlatformAccessToken(devSession.accessToken).mfaVerified, true);

      process.env.NODE_ENV = 'production';
      process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS = 'true';
      const prodChallenge = await loginPlatformAdminWithPassword(
        { email: 'owner@schoolhub.example', password: 'PlatformPass@123' },
        deps
      );
      assert.equal(prodChallenge.requires2fa, true);
      assert.equal(prodChallenge.accessToken, undefined);
      assert.ok(prodChallenge.mfaToken);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevBypass === undefined) {
        delete process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS;
      } else {
        process.env.ALLOW_DEV_PLATFORM_2FA_BYPASS = prevBypass;
      }
    }
  });

  it('blocks expired and locked school licenses, allows grace with header, enforces feature flags, and uses 60s Redis cache TTL', async () => {
    const pastStart = new Date(Date.now() - 86400_000 * 30).toISOString();
    const pastEnd = new Date(Date.now() - 86400_000 * 2).toISOString();
    const futureGrace = new Date(Date.now() + 86400_000 * 3).toISOString();
    const futureEnd = new Date(Date.now() + 86400_000 * 30).toISOString();

    // Missing license -> 403
    mockLicenses.delete(101);
    const missingRes = await fetch(`${guardBaseUrl}/schools/101/data`);
    assert.equal(missingRes.status, 403);
    assert.equal(lastCacheTtl, 60);

    // Locked school -> 403 clear message
    mockLicenses.set(101, {
      school_id: 101,
      status: 'locked',
      starts_at: pastStart,
      ends_at: futureEnd,
      status_reason: 'Account locked due to unpaid balance.',
      plan_features: { transport: true },
    });
    const lockedRes = await fetch(`${guardBaseUrl}/schools/101/data`);
    const lockedBody = await lockedRes.json();
    assert.equal(lockedRes.status, 403);
    assert.match(lockedBody.message, /locked/i);

    // Expired license (past ends_at & past grace) -> 403
    mockLicenses.set(101, {
      school_id: 101,
      status: 'expired',
      starts_at: pastStart,
      ends_at: pastEnd,
      grace_ends_at: pastEnd,
      plan_features: { transport: true },
    });
    const expRes = await fetch(`${guardBaseUrl}/schools/101/data`);
    assert.equal(expRes.status, 403);

    // Grace period -> 200 with X-License-Warning: grace header
    mockLicenses.set(101, {
      school_id: 101,
      status: 'active',
      starts_at: pastStart,
      ends_at: pastEnd,
      grace_ends_at: futureGrace,
      plan_features: { transport: true },
    });
    const graceRes = await fetch(`${guardBaseUrl}/schools/101/data`);
    assert.equal(graceRes.status, 200);
    assert.equal(graceRes.headers.get('x-license-warning'), 'grace');

    // Feature flag disabled -> 403 on feature-gated route
    mockLicenses.set(101, {
      school_id: 101,
      status: 'active',
      starts_at: pastStart,
      ends_at: futureEnd,
      plan_features: { transport: true },
      feature_flags: { transport: false },
    });
    const featureRes = await fetch(`${guardBaseUrl}/schools/101/transport`);
    const featureBody = await featureRes.json();
    assert.equal(featureRes.status, 403);
    assert.match(featureBody.message, /transport/i);
  });

  it('logs every audited read-only support access before returning school data', async () => {
    const logged = [];
    const view = await getSupportSchoolView(
      {
        platformAdminId: 7,
        schoolId: 12,
        reason: 'Investigating fee receipt webhook mismatch ticket #409',
        ipAddress: '127.0.0.1',
        userAgent: 'SuperAdmin/1.0',
      },
      {
        findSupportSchoolReadOnlyView: async (schoolId) => ({
          id: schoolId,
          code: 'SH-12',
          name: 'Green Valley School',
          active_students: 240,
        }),
        insertSupportAccessLog: async (entry) => {
          logged.push(entry);
          return { id: 91, ...entry };
        },
      }
    );

    assert.equal(view.readOnly, true);
    assert.equal(view.audited, true);
    assert.equal(view.auditLogId, 91);
    assert.equal(logged.length, 1);
    assert.equal(logged[0].schoolId, 12);
    assert.equal(logged[0].platformAdminId, 7);
  });

  it('preserves public lead inquiry creation and protects all /platform endpoints', async () => {
    const res = await submitSchoolInquiry(
      {
        schoolName: 'Sunrise Public School',
        board: 'CBSE',
        city: 'Pune',
        state: 'Maharashtra',
        contactName: 'Dr. Kavita Joshi',
        contactDesignation: 'Principal',
        contactEmail: ' Principal@SunrisePune.EDU.IN ',
        contactPhone: '98220-12345',
      },
      {
        createSchoolInquiry: async (args) => ({ id: 1, ...args }),
      }
    );
    assert.ok(res.referenceCode.startsWith('INQ-'));

    let txArgs = null;
    await provisionSchoolFromInquiry(
      {
        inquiryId: 5,
        schoolCode: 'SPS-PUNE',
        slug: 'sunrise-pune',
        reviewerPlatformAdminId: 7,
      },
      {
        provisionSchoolFromInquiryTx: async (args) => {
          txArgs = args;
          return args;
        },
      }
    );
    assert.equal(txArgs.reviewerPlatformAdminId, 7);

    const badInquiry = await fetch(`${baseUrl}/api/v1/platform/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolName: 'A' }),
    });
    assert.equal(badInquiry.status, 400);

    const unauthSchools = await fetch(`${baseUrl}/api/v1/platform/schools`);
    assert.equal(unauthSchools.status, 401);

    const schoolTokOnPlatform = signAccessToken({ userId: 1, clientType: 'web' });
    const crossToken = await fetch(`${baseUrl}/api/v1/platform/schools`, {
      headers: { Authorization: `Bearer ${schoolTokOnPlatform}` },
    });
    assert.equal(crossToken.status, 401);

    const unauthAnalytics = await fetch(`${baseUrl}/api/v1/platform/analytics/overview`);
    assert.equal(unauthAnalytics.status, 401);

    const unauthSearch = await fetch(`${baseUrl}/api/v1/platform/search?q=dps`);
    assert.equal(unauthSearch.status, 401);

    const unauthNotifs = await fetch(`${baseUrl}/api/v1/platform/notifications`);
    assert.equal(unauthNotifs.status, 401);

    const schoolOnSearch = await fetch(`${baseUrl}/api/v1/platform/search?q=dps`, {
      headers: { Authorization: `Bearer ${schoolTokOnPlatform}` },
    });
    assert.equal(schoolOnSearch.status, 401);

    const schoolOnNotifs = await fetch(`${baseUrl}/api/v1/platform/notifications`, {
      headers: { Authorization: `Bearer ${schoolTokOnPlatform}` },
    });
    assert.equal(schoolOnNotifs.status, 401);

    const schoolOnAnalytics = await fetch(`${baseUrl}/api/v1/platform/analytics/overview`, {
      headers: { Authorization: `Bearer ${schoolTokOnPlatform}` },
    });
    assert.equal(schoolOnAnalytics.status, 401);

    const schoolOnEdit = await fetch(`${baseUrl}/api/v1/platform/schools/1`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${schoolTokOnPlatform}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Tamper', reason: 'test' }),
    });
    assert.equal(schoolOnEdit.status, 401);

    const schoolOnAudit = await fetch(`${baseUrl}/api/v1/platform/schools/1/audit-logs`, {
      headers: { Authorization: `Bearer ${schoolTokOnPlatform}` },
    });
    assert.equal(schoolOnAudit.status, 401);

    const schoolOnExport = await fetch(`${baseUrl}/api/v1/platform/schools/1/export`, {
      headers: { Authorization: `Bearer ${schoolTokOnPlatform}` },
    });
    assert.equal(schoolOnExport.status, 401);

    const unauthSchoolTickets = await fetch(`${baseUrl}/api/v1/schools/1/admin/support-tickets`);
    assert.equal(unauthSchoolTickets.status, 401);

    // Phase 2 HTTP isolation on application verification & private document endpoints
    const schoolOnCreateApp = await fetch(`${baseUrl}/api/v1/platform/applications`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${schoolTokOnPlatform}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ schoolName: 'Blocked School' }),
    });
    assert.equal(schoolOnCreateApp.status, 401);

    const schoolOnSignedUrl = await fetch(`${baseUrl}/api/v1/platform/documents/1/signed-url`, {
      headers: { Authorization: `Bearer ${schoolTokOnPlatform}` },
    });
    assert.equal(schoolOnSignedUrl.status, 401);

    const schoolOnComplete = await fetch(`${baseUrl}/api/v1/platform/applications/1/complete`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${schoolTokOnPlatform}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ adminName: 'A', adminEmail: 'a@b.com' }),
    });
    assert.equal(schoolOnComplete.status, 401);

    // Phase 3 HTTP isolation on plans, module registry, license lifecycle, and renewal reminders
    const schoolOnModules = await fetch(`${baseUrl}/api/v1/platform/modules`, {
      headers: { Authorization: `Bearer ${schoolTokOnPlatform}` },
    });
    assert.equal(schoolOnModules.status, 401);

    const schoolOnLifecycle = await fetch(`${baseUrl}/api/v1/platform/schools/1/license/lifecycle`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${schoolTokOnPlatform}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'suspended', reason: 'test' }),
    });
    assert.equal(schoolOnLifecycle.status, 401);

    const schoolOnReminders = await fetch(`${baseUrl}/api/v1/platform/licenses/reminders`, {
      headers: { Authorization: `Bearer ${schoolTokOnPlatform}` },
    });
    assert.equal(schoolOnReminders.status, 401);
  });

  it('handles analytics, school details, account managers, UPI/card/cash billing, and support tickets', async () => {
    let invalidatedKey = null;
    const managerPayload = [];
    const purchaseCalls = [];
    const ticketRows = [];

    const updatedManager = await assignSchoolAccountManager(
      {
        schoolId: 9,
        accountManagerAdminId: 7,
        accountManagerName: 'Riya Sharma',
        accountManagerEmail: 'RIYA@SchoolHub.Example',
        accountManagerPhone: '+91 9876543210',
      },
      {
        updateSchoolAccountManager: async (args) => {
          managerPayload.push(args);
          return args;
        },
      }
    );
    assert.equal(updatedManager.accountManagerEmail, 'riya@schoolhub.example');
    assert.equal(managerPayload.length, 1);

    await assert.rejects(
      () =>
        recordSchoolPurchase({
          schoolId: 9,
          amountPaise: 1500000,
          paymentMode: 'upi',
          billingPeriodStart: '2026-12-10T00:00:00Z',
          billingPeriodEnd: '2026-12-01T00:00:00Z',
          recordedBy: 7,
        }),
      { statusCode: 400 }
    );

    const purchase = await recordSchoolPurchase(
      {
        schoolId: 9,
        planCode: 'growth',
        amountPaise: 2499900,
        paymentMode: 'upi',
        paymentReference: 'UTR998877',
        nextDueAt: '2027-12-06T00:00:00Z',
        nextDueAmountPaise: 2499900,
        recordedBy: 7,
      },
      {
        recordSchoolPurchaseTx: async (args) => {
          purchaseCalls.push(args);
          return { id: 42, ...args };
        },
        invalidateCache: async (key) => {
          invalidatedKey = key;
        },
      }
    );
    assert.match(purchase.invoiceNumber, /^INV-\d{4}-[A-F0-9]{6}$/);
    assert.equal(purchaseCalls[0].paymentMode, 'upi');
    assert.equal(invalidatedKey, 'school:9:license');

    const createdTicket = await createSupportTicket(
      {
        schoolId: 9,
        raisedByName: 'Principal Verma',
        category: 'bug',
        priority: 'high',
        subject: 'Attendance export failing',
        description: 'CSV export gave HTTP 500 for Class 8.',
      },
      {
        insertSupportTicket: async (args) => {
          ticketRows.push(args);
          return { id: 101, status: 'open', ...args };
        },
      }
    );
    assert.match(createdTicket.ticketCode, /^TKT-\d{4}-[A-F0-9]{6}$/);

    const resolvedTicket = await modifySupportTicket(
      {
        ticketId: 101,
        status: 'resolved',
        resolutionNotes: 'Patched CSV character escaping',
      },
      {
        updateSupportTicket: async (args) => ({ id: args.ticketId, status: args.status }),
      }
    );
    assert.equal(resolvedTicket.status, 'resolved');

    const overview = await getPlatformAnalyticsOverview({
      findPlatformAnalyticsOverview: async () => ({
        schoolsSummary: { totalSchools: 4, activeSchools: 3, inactiveSchools: 1 },
      }),
    });
    assert.equal(overview.schoolsSummary.inactiveSchools, 1);

    const details = await getSchoolFullDetails(9, {
      findSchoolFullDetails: async (id) => ({ school: { id, code: 'DPS-PATNA' }, admins: [] }),
    });
    assert.equal(details.school.code, 'DPS-PATNA');

    const searchRes = await searchPlatform(
      { q: 'DPS', limit: 6 },
      {
        searchPlatformEntities: async ({ q, limit }) => ({
          schools: [{ id: 9, name: `Matched ${q}`, code: 'DPS-01', limit }],
          inquiries: [],
          purchases: [],
          tickets: [],
        }),
      }
    );
    assert.equal(searchRes.schools[0].code, 'DPS-01');

    const notifRes = await listPlatformNotifications({
      findPlatformNotifications: async () => [
        { id: 'ticket-1', severity: 'danger', category: 'ticket', title: 'Login failure' },
      ],
    });
    assert.equal(notifRes.length, 1);

    // Regression: normalized MRR handles monthly, quarterly, semi-annual, annual & ignores zero/invalid
    const normalizedMrr = computeNormalizedMrrPaise([
      {
        amount_paise: 100000,
        billing_period_start: '2026-11-01T00:00:00Z',
        billing_period_end: '2026-12-01T00:00:00Z',
      },
      {
        amount_paise: 12000000,
        billing_period_start: '2026-01-01T00:00:00Z',
        billing_period_end: '2027-01-01T00:00:00Z',
      },
      {
        amount_paise: 300000,
        billing_period_start: '2026-10-01T00:00:00Z',
        billing_period_end: '2026-12-30T00:00:00Z',
      },
      { amount_paise: 0 },
    ]);
    assert.equal(normalizedMrr, 100000 + 1000000 + 100000);

    // Regression: search validation & SQL wildcard escaping
    assert.throws(() => globalSearchQuerySchema.parse({ q: '   ' }));
    assert.throws(() => globalSearchQuerySchema.parse({ q: 'a'.repeat(121) }));
    assert.throws(() => globalSearchQuerySchema.parse({ q: 'dps', limit: 25 }));
    assert.throws(() => globalSearchQuerySchema.parse({ q: 'dps', page: 0 }));
    const parsedSearch = globalSearchQuerySchema.parse({ q: '  100%_dps\\  ', page: '2', limit: '6' });
    assert.equal(parsedSearch.page, 2);
    assert.equal(escapeLikePattern(parsedSearch.q), '100\\%\\_dps\\\\');

    // Regression: repeated 5xx crash alerts on the same route deduplicate cleanly
    const dedupedNotifs = buildPlatformNotificationItems({
      crashes: [
        {
          id: 10,
          school_id: 5,
          school_code: 'SCH-5',
          method: 'POST',
          route: '/api/v1/fees/pay',
          status_code: 500,
          occurrences: 4,
          message: 'DB timeout',
          created_at: '2026-12-06T10:00:00Z',
        },
        {
          id: 11,
          school_id: 5,
          school_code: 'SCH-5',
          method: 'POST',
          route: '/api/v1/fees/pay',
          status_code: 500,
          occurrences: 4,
          message: 'DB timeout',
          created_at: '2026-12-06T10:01:00Z',
        },
        {
          id: 12,
          school_id: 5,
          school_code: 'SCH-5',
          method: 'GET',
          route: '/api/v1/students',
          status_code: 502,
          occurrences: 1,
          message: 'Upstream failure',
          created_at: '2026-12-06T10:02:00Z',
        },
      ],
    });
    assert.equal(dedupedNotifs.length, 2);
    assert.match(dedupedNotifs[0].detail, /4x in 24h/);

    // Phase 1: school profile edit schema requires audit reason & service normalizes fields
    assert.throws(() => updatePlatformSchoolSchema.parse({ name: 'Valid Name', reason: 'ab' }));
    const parsedEdit = updatePlatformSchoolSchema.parse({
      name: '  Delhi Public School  ',
      slug: 'DPS-PATNA',
      email: 'info@dps.example',
      reason: 'Updated verified email',
    });
    assert.equal(parsedEdit.slug, 'dps-patna');

    const updatedProfile = await updateSchoolProfileForPlatform(
      {
        schoolId: 9,
        name: '  Delhi Public School ',
        email: 'INFO@DPS.EXAMPLE',
        phone: '9876543210',
        slug: 'DPS-PATNA',
        reason: 'Updated contact info',
        platformAdminId: 7,
      },
      {
        updatePlatformSchoolProfileTx: async (args) => args,
      }
    );
    assert.equal(updatedProfile.email, 'info@dps.example');
    assert.equal(updatedProfile.slug, 'dps-patna');

    const auditFeed = await getSchoolAuditAndActivityLogs(9, {
      findSchoolAuditAndActivityLogs: async () => [
        { id: 'audit-1', action: 'platform.school_profile_updated', reason: 'Updated contact info' },
      ],
    });
    assert.equal(auditFeed.length, 1);

    const exported = await exportSchoolDataForPlatform(9, {
      exportSchoolDataBundle: async () => ({
        exportedAt: '2026-12-06T12:00:00Z',
        school: { id: 9, code: 'DPS-PATNA' },
        admins: [{ id: 1, name: 'Admin', email: 'admin@dps.example' }],
      }),
    });
    assert.equal(exported.school.code, 'DPS-PATNA');
    assert.equal(exported.admins[0].password_hash, undefined);
  });

  it(
    'runs 030 platform schema constraints inside rolled-back live Neon DB transaction',
    { skip: process.env.RUN_LIVE_DB_TESTS !== '1' },
    async () => {
      const sql030 = fs.readFileSync(
        new URL('../src/sql/030_platform_layer_and_licenses.sql', import.meta.url),
        'utf8'
      );
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(sql030);

        const pa = await client.query(
          `INSERT INTO platform_admins (name, email, password_hash, totp_secret)
           VALUES ('Tmp Owner', 'tmp-r1-owner@schoolhub.example', 'hash', 'JBSWY3DPEHPK3PXP')
           RETURNING id`
        );
        const paId = pa.rows[0].id;

        const sch = await client.query(
          `INSERT INTO schools (name, code) VALUES ('Tmp R1 School', 'TMP-R1-01') RETURNING id`
        );
        const schoolId = sch.rows[0].id;

        const plan = await client.query(`SELECT id FROM plans WHERE code = 'starter'`);
        await client.query(
          `INSERT INTO school_licenses (
             school_id, plan_id, starts_at, ends_at, status, max_students, max_storage_mb, updated_by
           )
           VALUES ($1, $2, NOW(), NOW() + INTERVAL '30 days', 'active', 500, 5120, $3)`,
          [schoolId, plan.rows[0].id, paId]
        );

        await client.query(
          `INSERT INTO support_access_logs (platform_admin_id, school_id, target_resource, reason)
           VALUES ($1, $2, 'school_overview', 'Live rolled-back R1 audit test')`,
          [paId, schoolId]
        );

        await client.query(
          `INSERT INTO usage_snapshots (school_id, active_students, active_teachers)
           VALUES ($1, 10, 2)`,
          [schoolId]
        );

        await client.query(
          `INSERT INTO error_events (school_id, route, method, status_code, message)
           VALUES ($1, '/api/v1/schools/tmp', 'GET', 500, 'Synthetic error test')`,
          [schoolId]
        );

        const sql031 = fs.readFileSync(
          new URL('../src/sql/031_superadmin_billing_tickets_managers.sql', import.meta.url),
          'utf8'
        );
        await client.query(sql031);

        await client.query(
          `INSERT INTO school_billing_history (
             school_id, invoice_number, amount_paise, payment_mode, payment_status, recorded_by
           )
           VALUES ($1, 'INV-TMP-001', 1999900, 'upi', 'paid', $2)`,
          [schoolId, paId]
        );

        await client.query(
          `INSERT INTO support_tickets (
             ticket_code, school_id, raised_by_name, category, priority, subject, description
           )
           VALUES ('TKT-TMP-001', $1, 'Tmp Principal', 'bug', 'critical', 'Sync crash', 'App crashed on submit')`,
          [schoolId]
        );

        // Verify escaped wildcard query does not match unrelated schools
        const escapedPattern = `%${escapeLikePattern('100%_NO_MATCH')}%`;
        const wildcardMatch = await client.query(
          `SELECT id FROM schools WHERE name ILIKE $1 ESCAPE '\\'`,
          [escapedPattern]
        );
        assert.equal(wildcardMatch.rows.length, 0);

        // Verify expired license with past next_due_at is excluded from active overdue alert filter
        await client.query(
          `UPDATE school_licenses
           SET status = 'expired', next_due_at = NOW() - INTERVAL '5 days'
           WHERE school_id = $1`,
          [schoolId]
        );
        const expiredOverdue = await client.query(
          `SELECT school_id FROM school_licenses
           WHERE school_id = $1
             AND status IN ('active', 'grace', 'limited')
             AND next_due_at IS NOT NULL
             AND next_due_at < NOW()`,
          [schoolId]
        );
        assert.equal(expiredOverdue.rows.length, 0);

        // Verify platform audit insert with actor_user_id IS NULL works on 014_audit_logs
        await client.query(
          `INSERT INTO audit_logs (school_id, actor_user_id, entity_type, entity_id, action, metadata)
           VALUES ($1, NULL, 'school', $1, 'platform.school_profile_updated', '{"reason":"Live tx check"}'::jsonb)`,
          [schoolId]
        );

        // Phase 2 live constraint verification on 032 inside same rolled-back transaction
        const sql032 = fs.readFileSync(
          new URL('../src/sql/032_school_verification_documents_audit.sql', import.meta.url),
          'utf8'
        );
        await client.query(sql032);

        const appRow = await client.query(
          `INSERT INTO school_inquiries (
             reference_code, school_name, school_code, udise_code, board, city, state, pin_code,
             contact_name, contact_email, contact_phone, registration_type, registration_name, registration_number,
             verification_status, document_status
           )
           VALUES (
             'INQ-TMP-032', 'Phase2 Test Academy', 'P2-ACAD', '10280100999', 'CBSE', 'Patna', 'Bihar', '800001',
             'Dr. Verma', 'verma@p2.example', '9876543210', 'trust', 'P2 Trust', 'TR-998',
             'verifying', 'submitted'
           )
           RETURNING id`
        );
        const appId = appRow.rows[0].id;

        await client.query(
          `INSERT INTO school_verification_checks (inquiry_id, check_type, status, reviewer_id, notes)
           VALUES ($1, 'udise', 'verified', $2, 'Matched UDISE+')`,
          [appId, paId]
        );

        await client.query('SAVEPOINT sp_invalid_doc');
        await assert.rejects(() =>
          client.query(
            `INSERT INTO school_documents (
               inquiry_id, document_type, storage_provider, storage_key, original_filename, mime_type, file_size_bytes
             )
             VALUES ($1, 'aadhaar_card', 'local_private', 'k', 'aadhaar.pdf', 'application/pdf', 1024)`,
            [appId]
          )
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_invalid_doc');

        await client.query(
          `INSERT INTO platform_audit_logs (
             actor_platform_admin_id, inquiry_id, entity_type, entity_id, action, reason
           )
           VALUES ($1, $2, 'school_application', $2, 'platform.application_created', 'Rolled-back 032 test')`,
          [paId, appId]
        );

        // Phase 3 live constraint verification on 033 inside same rolled-back transaction
        const sql033 = fs.readFileSync(
          new URL('../src/sql/033_plans_modules_license_history.sql', import.meta.url),
          'utf8'
        );
        await client.query(sql033);

        const customPlanRes = await client.query(
          `INSERT INTO plans (
             code, name, price_paise, billing_cycle, default_max_students, max_teachers, max_admins
           )
           VALUES ('tmp_custom', 'Tmp Custom Plan', 3500000, 'annual', 1200, 90, 6)
           RETURNING id`
        );
        const customPlanId = customPlanRes.rows[0].id;

        await client.query(
          `INSERT INTO school_module_overrides (school_id, module_code, is_enabled, reason, updated_by)
           VALUES ($1, 'analytics', TRUE, 'Rolled-back beta override', $2)`,
          [schoolId, paId]
        );

        const licRow = await client.query(
          `SELECT id, ends_at FROM school_licenses WHERE school_id = $1 LIMIT 1`,
          [schoolId]
        );
        const licId = licRow.rows[0].id;
        const licEndsAt = licRow.rows[0].ends_at;

        await client.query(
          `INSERT INTO license_history (
             school_id, license_id, action, reason, previous_plan_id, new_plan_id, changed_by
           )
           VALUES ($1, $2, 'upgraded', 'Rolled-back 033 history check', $3, $4, $5)`,
          [schoolId, licId, plan.rows[0].id, customPlanId, paId]
        );

        await client.query(
          `INSERT INTO renewal_reminder_logs (
             school_id, license_id, reminder_window_days, license_ends_at, recipient_email, status, created_by
           )
           VALUES ($1, $2, 30, $3, 'billing@tmp.example', 'sent', $4)`,
          [schoolId, licId, licEndsAt, paId]
        );

        await client.query('SAVEPOINT sp_dup_reminder');
        await assert.rejects(() =>
          client.query(
            `INSERT INTO renewal_reminder_logs (
               school_id, license_id, reminder_window_days, license_ends_at, recipient_email, status
             )
             VALUES ($1, $2, 30, $3, 'billing@tmp.example', 'sent')`,
            [schoolId, licId, licEndsAt]
          )
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dup_reminder');

        // Phase 4 live constraint verification on 034 inside same rolled-back transaction
        const sql034 = fs.readFileSync(
          new URL('../src/sql/034_admin_invitations_and_transfer.sql', import.meta.url),
          'utf8'
        );
        await client.query(sql034);

        const adminRes = await client.query(
          `INSERT INTO users (name, email, phone, password_hash, must_setup_2fa, onboarding_status)
           VALUES ('Live Invite Admin', 'live-invite@tmp.example', '9800001111', NULL, TRUE, 'invited')
           RETURNING id`
        );
        const invitedAdminId = adminRes.rows[0].id;
        await client.query(
          `UPDATE schools SET primary_admin_user_id = $1 WHERE id = $2`,
          [invitedAdminId, schoolId]
        );

        const tokPair = generateCryptographicInviteToken();
        await client.query(
          `INSERT INTO school_admin_invitations (
             school_id, invited_user_id, name, email, designation, is_primary_admin, token_hash, expires_at, invited_by_admin_id
           )
           VALUES ($1, $2, 'Live Invite Admin', 'live-invite@tmp.example', 'Principal', TRUE, $3, $4, $5)`,
          [schoolId, invitedAdminId, tokPair.tokenHash, tokPair.expiresAt, paId]
        );

        await client.query('SAVEPOINT sp_dup_invite_hash');
        await assert.rejects(() =>
          client.query(
            `INSERT INTO school_admin_invitations (
               school_id, name, email, token_hash, expires_at
             )
             VALUES ($1, 'Dup Hash', 'dup@tmp.example', $2, $3)`,
            [schoolId, tokPair.tokenHash, tokPair.expiresAt]
          )
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dup_invite_hash');

        await client.query(
          `INSERT INTO admin_recovery_and_transfer_logs (
             school_id, event_type, performed_by_platform_admin_id, to_user_id, verification_method, revoked_sessions_count, reason
           )
           VALUES ($1, '2fa_recovery_approved', $2, $3, 'video_kyc_callback', 2, 'Rolled-back 034 verification')`,
          [schoolId, paId, invitedAdminId]
        );

        // Phase 5 live constraint verification on 035 inside same rolled-back transaction
        const sql035 = fs.readFileSync(
          new URL('../src/sql/035_platform_rbac_gst_tickets_settings.sql', import.meta.url),
          'utf8'
        );
        await client.query(sql035);

        await client.query(
          `INSERT INTO platform_admins (name, email, password_hash, role, created_by)
           VALUES ('Billing Ops', 'billing-ops@tmp.example', 'hash', 'billing_manager', $1)`,
          [paId]
        );

        await client.query('SAVEPOINT sp_invalid_staff_role');
        await assert.rejects(() =>
          client.query(
            `INSERT INTO platform_admins (name, email, password_hash, role)
             VALUES ('Bad Role', 'bad-role@tmp.example', 'hash', 'unknown_role')`
          )
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_invalid_staff_role');

        const billRes = await client.query(
          `INSERT INTO school_billing_history (
             school_id, invoice_number, amount_paise, payment_mode, payment_status,
             taxable_amount_paise, gst_rate_bps, cgst_paise, sgst_paise, igst_paise, recorded_by
           )
           VALUES ($1, 'INV-TMP-035', 11800, 'upi', 'paid', 10000, 1800, 900, 900, 0, $2)
           RETURNING id`,
          [schoolId, paId]
        );
        const billId = billRes.rows[0].id;

        await client.query('SAVEPOINT sp_over_refund');
        await assert.rejects(() =>
          client.query(
            `UPDATE school_billing_history SET refund_amount_paise = 20000 WHERE id = $1`,
            [billId]
          )
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_over_refund');

        const tkRes = await client.query(
          `INSERT INTO support_tickets (
             ticket_code, school_id, raised_by_name, category, priority, subject, description
           )
           VALUES ('TKT-035-TMP', $1, 'Principal', 'billing', 'high', 'GST invoice query', 'Need IGST breakdown')
           RETURNING id`,
          [schoolId]
        );
        await client.query(
          `INSERT INTO support_ticket_messages (
             ticket_id, sender_type, sender_platform_admin_id, sender_name, message, is_internal_note
           )
           VALUES ($1, 'platform_admin', $2, 'Live Owner', 'Investigating invoice', TRUE)`,
          [tkRes.rows[0].id, paId]
        );

        await client.query(
          `INSERT INTO platform_announcements (
             title, body, severity, target_scope, target_school_ids, created_by
           )
           VALUES ('Scheduled Upgrade', 'DB maintenance Sunday 2 AM IST', 'maintenance', 'specific_schools', $1::int[], $2)`,
          [[schoolId], paId]
        );

        await client.query(
          `UPDATE platform_settings SET platform_state = 'Maharashtra', otp_expiry_minutes = 12, updated_by = $1 WHERE id = 1`,
          [paId]
        );
      } finally {
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );

  it('enforces Phase 2 private documents, anti-Aadhaar policy, signed URLs, and verification gates', () => {
    // 1. Reject Aadhaar / personal ID & unsigned public URLs
    assert.throws(
      () => assertAllowedPrivateDocument({ documentType: 'aadhaar_card', originalFilename: 'doc.pdf' }),
      { statusCode: 400 }
    );
    assert.throws(
      () => assertAllowedPrivateDocument({ documentType: 'registration_cert', originalFilename: 'director_aadhaar.pdf' }),
      { statusCode: 400 }
    );
    assert.throws(() =>
      registerPrivateDocumentSchema.parse({
        inquiryId: 1,
        documentType: 'registration_cert',
        storageKey: 'https://res.cloudinary.com/demo/public.pdf',
        originalFilename: 'cert.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 1024,
      })
    );

    // 2. Short-lived HMAC signed URL generation + tamper/expiry rejection
    const signed = createShortLivedPrivateDocumentUrl({
      documentId: 77,
      storageProvider: 'local_private',
      storageKey: 'application-1/registration_cert-abc.pdf',
      ttlSeconds: 120,
    });
    assert.match(signed.url, /\/api\/v1\/platform\/documents\/77\/file\?exp=\d+&sig=[a-f0-9]+/);
    const urlObj = new URL(`http://localhost${signed.url}`);
    const exp = urlObj.searchParams.get('exp');
    const sig = urlObj.searchParams.get('sig');
    assert.equal(
      verifyLocalPrivateDocumentToken({
        documentId: 77,
        storageKey: 'application-1/registration_cert-abc.pdf',
        expiresAtUnix: exp,
        signature: sig,
      }),
      true
    );
    assert.equal(
      verifyLocalPrivateDocumentToken({
        documentId: 78,
        storageKey: 'application-1/registration_cert-abc.pdf',
        expiresAtUnix: exp,
        signature: sig,
      }),
      false
    );
    assert.equal(
      verifyLocalPrivateDocumentToken({
        documentId: 77,
        storageKey: 'application-1/registration_cert-abc.pdf',
        expiresAtUnix: exp,
        signature: sig,
        nowUnix: Number(exp) + 10,
      }),
      false
    );

    // 3. Step 1 & Step 3 Zod schemas validate legal info and omit any password field
    const appPayload = createApplicationSchema.parse({
      schoolName: 'Nalanda Public Academy',
      schoolCode: 'nalanda-01',
      board: 'CBSE',
      addressLine: 'Boring Road, Patna',
      city: 'Patna',
      state: 'Bihar',
      pinCode: '800001',
      contactPhone: '9876543210',
      contactEmail: 'office@nalanda.example',
      registrationType: 'trust',
      registrationName: 'Nalanda Education Trust',
      registrationNumber: 'REG-2026-88',
      studentCountEstimate: 600,
      estimatedTeachers: 35,
    });
    assert.equal(appPayload.schoolCode, 'NALANDA-01');

    const step3Payload = completeApplicationSchema.parse({
      planCode: 'starter',
      adminName: 'Dr. Meera Sinha',
      adminEmail: 'meera@nalanda.example',
      adminDesignation: 'Principal',
    });
    assert.equal(step3Payload.adminPassword, undefined);

    // 4. Mandatory verification gate blocks approval until checks & private docs are complete
    const blocked = computeVerificationReadiness({
      inquiry: { udise_code: '102801001', affiliation_number: 'AFF-1' },
      checks: [
        { check_type: 'udise', status: 'verified' },
        { check_type: 'board_affiliation', status: 'pending' },
        { check_type: 'phone_callback', status: 'verified' },
        { check_type: 'email_verification', status: 'verified' },
        { check_type: 'authorization_letter', status: 'verified' },
        { check_type: 'agreement', status: 'pending' },
      ],
      documents: [{ document_type: 'registration_cert', review_status: 'approved' }],
    });
    assert.equal(blocked.canApproveVerified, false);
    assert.equal(blocked.canSignAgreement, false);
    assert.ok(blocked.missingForVerified.length >= 2);

    const ready = computeVerificationReadiness({
      inquiry: { udise_code: '102801001', affiliation_number: 'AFF-1' },
      checks: [
        { check_type: 'udise', status: 'verified' },
        { check_type: 'board_affiliation', status: 'verified' },
        { check_type: 'phone_callback', status: 'verified' },
        { check_type: 'email_verification', status: 'verified' },
        { check_type: 'authorization_letter', status: 'verified' },
        { check_type: 'agreement', status: 'verified' },
      ],
      documents: [
        { document_type: 'registration_cert', review_status: 'approved' },
        { document_type: 'affiliation_cert', review_status: 'approved' },
        { document_type: 'authorization_letter', review_status: 'approved' },
        { document_type: 'agreement', review_status: 'approved' },
      ],
    });
    assert.equal(ready.canApproveVerified, true);
    assert.equal(ready.canSignAgreement, true);
  });

  it('enforces Phase 3 five-layer module hierarchy, seat limits, suspended state, and renewal windows', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const modules = computeEffectiveModules({
      planFeatures: { attendance: true, academics: false, transport: true },
      licenseFeatureFlags: { homework: true, gate_logs: true },
      planModuleOverrides: [{ module_code: 'fees', is_enabled: true }],
      schoolModuleOverrides: [{ module_code: 'transport', is_enabled: false }],
      registryModules: [
        { code: 'attendance', availability_status: 'ga', is_active: true, depends_on: null },
        { code: 'academics', availability_status: 'ga', is_active: true, depends_on: null },
        { code: 'fees', availability_status: 'ga', is_active: true, depends_on: null },
        { code: 'transport', availability_status: 'ga', is_active: true, depends_on: null },
        { code: 'homework', availability_status: 'ga', is_active: true, depends_on: 'academics' },
        {
          code: 'gate_logs',
          availability_status: 'scheduled',
          release_at: '2026-12-20T00:00:00Z',
          is_active: true,
          depends_on: null,
        },
      ],
      now,
    });
    assert.equal(modules.attendance, true);
    assert.equal(modules.fees, true);
    assert.equal(modules.transport, false);
    assert.equal(modules.homework, false); // blocked because dependency 'academics' is disabled
    assert.equal(modules.gate_logs, false); // blocked before scheduled release_at

    const suspended = evaluateLicenseRecord({
      status: 'suspended',
      status_reason: 'Suspended by compliance team',
      starts_at: '2026-01-01T00:00:00Z',
      ends_at: '2027-01-01T00:00:00Z',
    });
    assert.equal(suspended.allowed, false);
    assert.equal(suspended.statusCode, 403);
    assert.equal(suspended.status, 'suspended');

    assert.equal(evaluateSeatLimit({ limit: 500, currentCount: 499, seatType: 'student' }).allowed, true);
    assert.equal(evaluateSeatLimit({ limit: 500, currentCount: 500, seatType: 'student' }).allowed, false);
    assert.equal(evaluateSeatLimit({ limit: 40, currentCount: 40, seatType: 'teacher' }).allowed, false);
    assert.equal(evaluateSeatLimit({ limit: 3, currentCount: 3, seatType: 'admin' }).allowed, false);

    assert.equal(computeDueReminderWindow('2026-12-07T08:00:00Z', now), 1);
    assert.equal(computeDueReminderWindow('2026-12-12T12:00:00Z', now), 7);
    assert.equal(computeDueReminderWindow('2026-12-19T12:00:00Z', now), 14);
    assert.equal(computeDueReminderWindow('2027-01-04T12:00:00Z', now), 30);
    assert.equal(computeDueReminderWindow('2027-02-01T12:00:00Z', now), null);

    const parsedPlan = createPlanSchema.parse({
      code: 'campus_plus',
      name: 'Campus Plus',
      pricePaise: 7500000,
      billingCycle: 'annual',
      defaultMaxStudents: 3500,
      maxTeachers: 250,
      maxAdmins: 10,
      defaultMaxStorageMb: 51200,
      features: { attendance: true, analytics: true },
    });
    assert.equal(parsedPlan.maxTeachers, 250);

    const parsedLifecycle = licenseLifecycleSchema.parse({
      action: 'upgraded',
      planCode: 'enterprise',
      reason: 'Upgraded school campus plan',
    });
    assert.equal(parsedLifecycle.action, 'upgraded');
  });

  it('enforces Phase 4 passwordless invite tokens, mandatory school admin 2FA, reset, transfer & isolation', async () => {
    // 1. Zod schemas strip/forbid Super Admin setting school admin passwords
    const parsedAdminInvite = createSchoolAdminSchema.parse({
      name: 'New Principal',
      email: 'principal@school.edu.in',
      password: 'ShouldNeverBeAccepted',
    });
    assert.equal(parsedAdminInvite.password, undefined);

    const parsedSchoolCreate = createPlatformSchoolSchema.parse({
      schoolName: 'Sunrise Academy',
      schoolCode: 'SUNRISE-01',
      slug: 'sunrise-academy',
      adminName: 'Admin One',
      adminEmail: 'admin1@sunrise.edu.in',
      adminPassword: 'ShouldNotPassThrough',
    });
    assert.equal(parsedSchoolCreate.adminPassword, undefined);

    const parsedProv = provisionInquirySchema.parse({
      schoolCode: 'SUN-01',
      slug: 'sun-01',
      adminPassword: 'ShouldNotPassThrough',
    });
    assert.equal(parsedProv.adminPassword, undefined);

    // 2. Cryptographic 48h invite tokens store only SHA-256 hash
    const generated = generateCryptographicInviteToken();
    assert.equal(generated.rawToken.length, 64);
    assert.equal(generated.tokenHash, hashSha256Token(generated.rawToken));
    assert.notEqual(generated.tokenHash, generated.rawToken);
    const ttlHours = (generated.expiresAt.getTime() - Date.now()) / (60 * 60 * 1000);
    assert.ok(ttlHours > 47.9 && ttlHours <= 48.1);

    // 3. Expired, revoked, and consumed invite rejection + valid TOTP activation
    await assert.rejects(
      () =>
        inspectAdminInviteToken(generated.rawToken, {
          findActiveInvitationByHash: async () => ({
            id: 1,
            expires_at: new Date(Date.now() - 1000).toISOString(),
            revoked_at: null,
            consumed_at: null,
          }),
        }),
      { statusCode: 410 }
    );
    await assert.rejects(
      () =>
        inspectAdminInviteToken(generated.rawToken, {
          findActiveInvitationByHash: async () => ({
            id: 1,
            expires_at: new Date(Date.now() + 3600000).toISOString(),
            revoked_at: new Date().toISOString(),
            consumed_at: null,
          }),
        }),
      { statusCode: 410 }
    );
    await assert.rejects(
      () =>
        inspectAdminInviteToken(generated.rawToken, {
          findActiveInvitationByHash: async () => ({
            id: 1,
            expires_at: new Date(Date.now() + 3600000).toISOString(),
            revoked_at: null,
            consumed_at: new Date().toISOString(),
          }),
        }),
      { statusCode: 409 }
    );

    const adminTotpSecret = generateTotpSecret();
    const inspected = await inspectAdminInviteToken(generated.rawToken, {
      findActiveInvitationByHash: async (hash) => {
        assert.equal(hash, generated.tokenHash);
        return {
          id: 9,
          school_id: 21,
          school_name: 'Nalanda Public Academy',
          school_code: 'NALANDA',
          name: 'Dr. Meera Sinha',
          email: 'meera@nalanda.example',
          designation: 'Principal',
          is_primary_admin: true,
          invited_user_id: 88,
          totp_secret: adminTotpSecret,
          expires_at: generated.expiresAt.toISOString(),
          revoked_at: null,
          consumed_at: null,
        };
      },
    });
    assert.equal(inspected.manualSecret, adminTotpSecret);
    assert.ok(inspected.otpauthUri.includes('otpauth://totp/'));

    const validCode = generateTotpCode(adminTotpSecret);
    const activated = await acceptAdminInvite(
      {
        token: generated.rawToken,
        password: 'MyStrongAdminPass@2026',
        totpCode: validCode,
        userAgent: 'test',
        ipAddress: '127.0.0.1',
      },
      {
        acceptSchoolAdminInviteTx: async ({ tokenHash, verifyTotpFn }) => {
          assert.equal(tokenHash, generated.tokenHash);
          assert.equal(verifyTotpFn(adminTotpSecret), true);
          assert.equal(verifyTotpCode({ secret: adminTotpSecret, code: '000000' }), false);
          return {
            user: {
              id: 88,
              name: 'Dr. Meera Sinha',
              email: 'meera@nalanda.example',
              phone: null,
            },
          };
        },
        findUserSchoolRoles: async () => [{ school_id: 21, role: 'admin', school_name: 'Nalanda Public Academy' }],
        saveRefreshToken: async () => {},
      }
    );
    assert.ok(activated.accessToken);
    assert.equal(activated.roles[0].school_id, 21);

    // 4. Web School Admin login requires mandatory TOTP 2FA gate before issuing session JWT
    const pwHash = await bcrypt.hash('MyStrongAdminPass@2026', 4);
    const challenge = await loginWithPassword(
      {
        identifier: 'meera@nalanda.example',
        password: 'MyStrongAdminPass@2026',
        clientType: 'web',
      },
      {
        findUserByEmail: async () => ({
          id: 88,
          name: 'Dr. Meera Sinha',
          email: 'meera@nalanda.example',
          password_hash: pwHash,
          is_active: true,
          totp_secret: adminTotpSecret,
          totp_enabled: true,
          must_setup_2fa: false,
        }),
        findUserSchoolRoles: async () => [{ school_id: 21, role: 'admin', school_name: 'Nalanda' }],
        saveUserTotpSecret: async () => {},
      }
    );
    assert.equal(challenge.requires2fa, true);
    assert.equal(challenge.setupRequired, false);
    assert.ok(challenge.mfaToken);

    const verifiedAdminSession = await verifySchoolAdminWeb2fa(
      {
        mfaToken: challenge.mfaToken,
        totpCode: validCode,
        userAgent: 'test',
        ipAddress: '127.0.0.1',
      },
      {
        findUserById: async () => ({
          id: 88,
          name: 'Dr. Meera Sinha',
          email: 'meera@nalanda.example',
          is_active: true,
          totp_secret: adminTotpSecret,
        }),
        saveUserTotpEnrollment: async () => {},
        findUserSchoolRoles: async () => [{ school_id: 21, role: 'admin' }],
        saveRefreshToken: async () => {},
      }
    );
    assert.ok(verifiedAdminSession.accessToken);

    // 5. Self-service password reset hashes token and revokes active sessions
    let savedResetHash = null;
    const resetReq = await requestSelfPasswordReset(
      { email: 'meera@nalanda.example', ipAddress: '127.0.0.1' },
      {
        findUserByEmail: async () => ({ id: 88, email: 'meera@nalanda.example', is_active: true }),
        savePasswordResetTokenTx: async ({ tokenHash }) => {
          savedResetHash = tokenHash;
        },
      }
    );
    assert.equal(resetReq.accepted, true);
    assert.ok(resetReq.devResetToken);
    assert.equal(savedResetHash, hashSha256Token(resetReq.devResetToken));

    const resetDone = await confirmSelfPasswordReset(
      {
        token: resetReq.devResetToken,
        newPassword: 'UpdatedStrongPass@2026',
        totpCode: validCode,
        ipAddress: '127.0.0.1',
      },
      {
        consumePasswordResetTokenTx: async ({ tokenHash, totpCode, verifyTotpFn }) => {
          assert.equal(tokenHash, savedResetHash);
          assert.equal(verifyTotpFn(adminTotpSecret, totpCode), true);
          return { reset: true, userId: 88 };
        },
      }
    );
    assert.equal(resetDone.reset, true);

    // 6. Platform admin governance routes remain isolated from school tokens (401)
    const schoolTok = signAccessToken({ userId: 88, clientType: 'web' });
    const unauthGov = await fetch(`${baseUrl}/api/v1/platform/schools/1/admins/governance`);
    assert.equal(unauthGov.status, 401);
    const schoolOnGov = await fetch(`${baseUrl}/api/v1/platform/schools/1/admins/governance`, {
      headers: { Authorization: `Bearer ${schoolTok}` },
    });
    assert.equal(schoolOnGov.status, 401);
    const schoolOnTransfer = await fetch(`${baseUrl}/api/v1/platform/schools/1/admins/transfer-primary`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${schoolTok}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ toUserId: 2, reason: 'Unauthorized attempt' }),
    });
    assert.equal(schoolOnTransfer.status, 401);
  });

  it('enforces Phase 5 Platform Staff RBAC, GST invoice calculations, refunds, ticket threads, announcements & settings', async () => {
    // 1. Platform Staff RBAC permission matrix & middleware checks
    const owner = { id: 1, role: 'owner', is_active: true };
    const supportMgr = { id: 2, role: 'support_manager', is_active: true };
    const billingMgr = { id: 3, role: 'billing_manager', is_active: true };
    const verifMgr = { id: 4, role: 'verification_manager', is_active: true };

    assert.equal(hasPlatformPermission(owner, 'staff:write'), true);
    assert.equal(hasPlatformPermission(supportMgr, 'support:write'), true);
    assert.equal(hasPlatformPermission(supportMgr, 'announcements:write'), true);
    assert.equal(hasPlatformPermission(supportMgr, 'billing:write'), false);
    assert.equal(hasPlatformPermission(billingMgr, 'billing:write'), true);
    assert.equal(hasPlatformPermission(billingMgr, 'staff:write'), false);
    assert.equal(hasPlatformPermission(verifMgr, 'verification:write'), true);
    assert.equal(hasPlatformPermission(verifMgr, 'settings:write'), false);

    const guardStaffWrite = requirePlatformPermission('staff:write');
    let passed = false;
    guardStaffWrite({ platformAdmin: owner }, {}, () => {
      passed = true;
    });
    assert.equal(passed, true);
    assert.throws(
      () => guardStaffWrite({ platformAdmin: billingMgr }, {}, () => {}),
      { statusCode: 403 }
    );

    // 2. GST intra-state CGST+SGST vs inter-state IGST calculation
    const intra = computeGstBreakdown({
      amountPaise: 118000,
      gstRateBps: 1800,
      schoolState: 'Bihar',
      platformState: 'bihar',
    });
    assert.equal(intra.taxableAmountPaise, 100000);
    assert.equal(intra.cgstPaise, 9000);
    assert.equal(intra.sgstPaise, 9000);
    assert.equal(intra.igstPaise, 0);

    const inter = computeGstBreakdown({
      amountPaise: 118000,
      gstRateBps: 1800,
      schoolState: 'Maharashtra',
      platformState: 'Bihar',
    });
    assert.equal(inter.taxableAmountPaise, 100000);
    assert.equal(inter.cgstPaise, 0);
    assert.equal(inter.sgstPaise, 0);
    assert.equal(inter.igstPaise, 18000);

    // 3. Zod schemas + service delegations for Phase 5 actions
    const staffPayload = createPlatformStaffSchema.parse({
      name: 'Compliance Reviewer',
      email: 'verify@schoolhub.example',
      password: 'StaffPassword@2026',
      role: 'verification_manager',
    });
    assert.equal(staffPayload.role, 'verification_manager');

    await createPlatformStaffMember(
      {
        ...staffPayload,
        createdByAdminId: 1,
        ipAddress: '127.0.0.1',
      },
      {
        createPlatformStaffTx: async ({ email, role, passwordHash }) => {
          assert.equal(email, 'verify@schoolhub.example');
          assert.equal(role, 'verification_manager');
          assert.ok(passwordHash.startsWith('$2'));
          return { id: 9, email, role };
        },
      }
    );

    const upd = await updatePlatformStaffMember(
      { targetAdminId: 9, actorAdminId: 1, role: 'super_admin', reason: 'Promoted reviewer' },
      { updatePlatformStaffTx: async (args) => ({ id: args.targetAdminId, role: args.role }) }
    );
    assert.equal(upd.role, 'super_admin');

    const refundInput = issueRefundSchema.parse({
      refundAmountPaise: 50000,
      refundReference: 'UTR-REF-99',
      reason: 'Duplicate annual charge',
    });
    const refundRes = await issuePurchaseRefund(
      { purchaseId: 5, ...refundInput, actorAdminId: 1 },
      { issueBillingRefundTx: async (args) => ({ id: args.purchaseId, payment_status: 'refunded' }) }
    );
    assert.equal(refundRes.payment_status, 'refunded');

    const msgInput = ticketMessageSchema.parse({
      message: 'We have deployed a patch for fee receipt PDF.',
      isInternalNote: false,
    });
    const msgRes = await addTicketMessageForPlatform(
      { ticketId: 12, senderPlatformAdminId: 2, senderName: 'Support Lead', ...msgInput },
      { addSupportTicketMessageTx: async (args) => ({ id: 44, ...args }) }
    );
    assert.equal(msgRes.senderType, 'platform_admin');

    const annInput = createAnnouncementSchema.parse({
      title: 'v2.4 Maintenance Window',
      body: 'Scheduled backup maintenance from 01:00 to 01:30 IST.',
      severity: 'maintenance',
      targetScope: 'active_schools',
    });
    const annRes = await createAnnouncementForPlatform(
      { ...annInput, actorAdminId: 1 },
      { createPlatformAnnouncementTx: async (args) => ({ id: 3, ...args }) }
    );
    assert.equal(annRes.severity, 'maintenance');

    const cfgInput = updatePlatformSettingsSchema.parse({
      platformState: 'Karnataka',
      otpExpiryMinutes: 8,
      maintenanceMode: false,
      releaseFlags: { parent_chat_v2: true },
      reason: 'Update GST state & OTP expiry',
    });
    const cfgRes = await saveSystemSettings(
      { ...cfgInput, actorAdminId: 1 },
      { updatePlatformSettingsTx: async (args) => ({ id: 1, ...args }) }
    );
    assert.equal(cfgRes.platformState, 'Karnataka');

    // 4. Platform Phase 5 endpoints reject unauthenticated & school user tokens (401)
    const schoolTok = signAccessToken({ userId: 1, clientType: 'web' });
    const protectedPaths = [
      '/api/v1/platform/staff',
      '/api/v1/platform/security/overview',
      '/api/v1/platform/settings',
      '/api/v1/platform/announcements',
      '/api/v1/platform/purchases/1/invoice',
      '/api/v1/platform/tickets/1/messages',
    ];
    for (const p of protectedPaths) {
      const r1 = await fetch(`${baseUrl}${p}`);
      assert.equal(r1.status, 401);
      const r2 = await fetch(`${baseUrl}${p}`, {
        headers: { Authorization: `Bearer ${schoolTok}` },
      });
      assert.equal(r2.status, 401);
    }
  });
});
