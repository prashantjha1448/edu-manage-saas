import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { requirePlatformAdmin } from '../src/middlewares/auth.middleware.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import {
  provisionSchoolFromInquiry,
  submitSchoolInquiry,
} from '../src/modules/platform/platform.service.js';

describe('Pan-India Platform Onboarding & Super-Admin Provisioning', () => {
  let server;
  let baseUrl;
  let guardServer;
  let guardBaseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const gApp = express();
    gApp.get(
      '/platform-only',
      (req, _res, next) => {
        req.user = { id: 99, is_platform_admin: req.headers['x-owner'] === '1' };
        req.clientType = req.headers['x-client'] || 'web';
        next();
      },
      requirePlatformAdmin,
      (_req, res) => res.json({ ok: true })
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

  it('normalizes Pan-India inquiry email/phone and generates reference code', async () => {
    let saved = null;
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
        createSchoolInquiry: async (args) => {
          saved = args;
          return { id: 1, ...args };
        },
      }
    );

    assert.ok(res.referenceCode.startsWith('INQ-'));
    assert.equal(saved.contactEmail, 'principal@sunrisepune.edu.in');
    assert.equal(saved.contactPhone, '+919822012345');
    assert.equal(saved.state, 'Maharashtra');
  });

  it('hashes admin password when provisioning school from inquiry', async () => {
    let txArgs = null;
    await provisionSchoolFromInquiry(
      {
        inquiryId: 5,
        schoolCode: 'SPS-PUNE',
        slug: 'sunrise-pune',
        adminPassword: 'TempSchoolPass@2026',
        reviewerUserId: 1,
      },
      {
        provisionSchoolFromInquiryTx: async (args) => {
          txArgs = args;
          return args;
        },
      }
    );
    assert.equal(txArgs.schoolCode, 'SPS-PUNE');
    assert.ok(txArgs.passwordHash.startsWith('$2'));
  });

  it('protects platform owner endpoints from unauthenticated, mobile, and non-owner users', async () => {
    const badInquiry = await fetch(`${baseUrl}/api/v1/platform/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolName: 'A' }),
    });
    assert.equal(badInquiry.status, 400);

    const unauth = await fetch(`${baseUrl}/api/v1/platform/inquiries`);
    assert.equal(unauth.status, 401);

    const nonOwner = await fetch(`${guardBaseUrl}/platform-only`, {
      headers: { 'x-owner': '0', 'x-client': 'web' },
    });
    assert.equal(nonOwner.status, 403);

    const mobileOwner = await fetch(`${guardBaseUrl}/platform-only`, {
      headers: { 'x-owner': '1', 'x-client': 'mobile' },
    });
    assert.equal(mobileOwner.status, 403);

    const webOwner = await fetch(`${guardBaseUrl}/platform-only`, {
      headers: { 'x-owner': '1', 'x-client': 'web' },
    });
    assert.equal(webOwner.status, 200);
  });
});
