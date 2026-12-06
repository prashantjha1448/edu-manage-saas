import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import {
  addAcademicYear,
  addSection,
  addSubject,
  registerSchool,
  resolveSchoolLanding,
  updateSchoolBranding,
} from '../src/modules/schools/schools.service.js';

describe('School & Academics Setup Service', () => {
  it('registers school with normalized code/phone/email and hashed admin password', async () => {
    let txArgs = null;
    const res = await registerSchool(
      {
        schoolName: '  CHH Public School  ',
        schoolCode: ' chh ',
        schoolEmail: 'Info@CHH.edu ',
        adminName: '  Principal Singh  ',
        adminPhone: '98765-43210',
        adminPassword: 'StrongAdminPassword1',
        ipAddress: '127.0.0.1',
      },
      {
        registerSchoolWithAdminTx: async (args) => {
          txArgs = args;
          return {
            school: { id: 1, name: args.schoolName, code: args.schoolCode },
            adminUser: { id: 1, name: args.adminName, phone: args.adminPhone },
          };
        },
      }
    );

    assert.equal(txArgs.schoolCode, 'CHH');
    assert.equal(txArgs.schoolEmail, 'info@chh.edu');
    assert.equal(txArgs.adminPhone, '+919876543210');
    assert.ok(txArgs.passwordHash.startsWith('$2'));
    assert.equal(res.school.code, 'CHH');
  });

  it('rejects academic year when endDate is not after startDate', async () => {
    await assert.rejects(
      () =>
        addAcademicYear({
          schoolId: 1,
          name: '2026-27',
          startDate: '2026-04-01',
          endDate: '2026-03-31',
        }),
      { statusCode: 400 }
    );
  });

  it('normalizes section name and subject code to uppercase', async () => {
    const sec = await addSection(
      { schoolId: 1, classId: 5, name: ' a ', capacity: 40 },
      { createSection: async (args) => args }
    );
    assert.equal(sec.name, 'A');

    const sub = await addSubject(
      { schoolId: 1, name: '  Mathematics ', code: ' math-01 ' },
      { createSubject: async (args) => args }
    );
    assert.equal(sub.name, 'Mathematics');
    assert.equal(sub.code, 'MATH-01');
  });
});

describe('School & Academics HTTP Validation & Auth', () => {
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

  it('validates /schools/register with Zod (400) and blocks unauthenticated class creation (401)', async () => {
    const regRes = await fetch(`${baseUrl}/api/v1/schools/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schoolName: 'A' }),
    });
    assert.equal(regRes.status, 400);

    const classRes = await fetch(`${baseUrl}/api/v1/schools/1/classes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Class 5', allowStudentLogin: true }),
    });
    assert.equal(classRes.status, 401);

    const brandingRes = await fetch(`${baseUrl}/api/v1/schools/1/branding`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ heroHeading: 'Hacked' }),
    });
    assert.equal(brandingRes.status, 401);

    const removedDirectoryRes = await fetch(`${baseUrl}/api/v1/schools/public`);
    assert.equal(removedDirectoryRes.status, 404);

    const emptyResolveRes = await fetch(`${baseUrl}/api/v1/schools/resolve`);
    assert.equal(emptyResolveRes.status, 400);
  });

  it('resolves school white-label site and rejects missing school with 404', async () => {
    const resolved = await resolveSchoolLanding(
      { slug: 'dps-katihar' },
      {
        resolvePublicSchoolSite: async ({ slug }) =>
          slug === 'dps-katihar'
            ? { id: 2, code: 'DPS-KAT', slug: 'dps-katihar', name: 'Delhi Public School, Katihar' }
            : null,
      }
    );
    assert.equal(resolved.code, 'DPS-KAT');

    await assert.rejects(
      () =>
        resolveSchoolLanding(
          { slug: 'missing' },
          { resolvePublicSchoolSite: async () => null }
        ),
      { statusCode: 404 }
    );

    const updated = await updateSchoolBranding(
      { schoolId: 2, heroHeading: 'DPS Katihar', actorUserId: 10 },
      { upsertSchoolBrandingTx: async (args) => args }
    );
    assert.equal(updated.schoolId, 2);
    assert.equal(updated.heroHeading, 'DPS Katihar');
  });
});
