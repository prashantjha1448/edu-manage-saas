import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { createRequirePermission } from '../src/middlewares/rbac.middleware.js';
import { parseListQuery, paginatedResponse } from '../src/modules/schoolAdmin/shared.js';

describe('School Admin ERP Security, RBAC & Pagination', () => {
  it('enforces RBAC permissions via requirePermission middleware', async () => {
    const mw = createRequirePermission({
      getEffectivePermissionsForRoles: async ({ roles }) => ({
        'fees.manage': roles.includes('admin'),
        'cms.manage': false,
      }),
    });

    const reqAllowed = { user: { id: 1 }, schoolId: 11, schoolRoles: ['admin'] };
    let called = false;
    await mw('fees.manage')(reqAllowed, {}, () => {
      called = true;
    });
    assert.equal(called, true);

    await assert.rejects(
      () => mw('cms.manage')(reqAllowed, {}, () => {}),
      { statusCode: 403 }
    );
  });

  it('standardizes list pagination, search, and sort sanitization', () => {
    const q = parseListQuery(
      { page: '2', limit: '25', search: ' Aarav ', sortBy: 'unknownField', sortDir: 'asc' },
      { allowedSortMap: { id: 's.id', name: 's.full_name' }, defaultSort: 'id' }
    );
    assert.equal(q.page, 2);
    assert.equal(q.limit, 25);
    assert.equal(q.offset, 25);
    assert.equal(q.search, 'Aarav');
    assert.equal(q.sortCol, 's.id');
    assert.equal(q.sortDir, 'ASC');

    const res = paginatedResponse({ items: [{ id: 1 }], total: 30, page: 2, limit: 25 });
    assert.equal(res.meta.totalPages, 2);
    assert.equal(res.meta.hasPrev, true);
    assert.equal(res.meta.hasNext, false);
  });
});

describe('School Admin ERP HTTP Route Protection', () => {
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

  it('blocks unauthenticated requests across all School Admin ERP phase endpoints (401)', async () => {
    const endpoints = [
      ['GET', '/api/v1/schools/1/admin/session-meta'],
      ['GET', '/api/v1/schools/1/admin/erp/setup/academic-years'],
      ['GET', '/api/v1/schools/1/admin/erp/people/parents'],
      ['GET', '/api/v1/schools/1/admin/erp/lifecycle/enquiries'],
      ['GET', '/api/v1/schools/1/admin/erp/attendance/summary'],
      ['GET', '/api/v1/schools/1/admin/erp/timetable/slots'],
      ['GET', '/api/v1/schools/1/admin/erp/exams/exams'],
      ['GET', '/api/v1/schools/1/admin/erp/finance/dues'],
      ['GET', '/api/v1/schools/1/admin/erp/communication/notices'],
      ['GET', '/api/v1/schools/1/admin/erp/transport/routes'],
      ['GET', '/api/v1/schools/1/admin/erp/extras/library/books'],
      ['GET', '/api/v1/schools/1/admin/erp/cms/site'],
      ['GET', '/api/v1/schools/1/admin/erp/reports/analytics'],
      ['GET', '/api/v1/schools/1/admin/erp/reports/permissions-matrix'],
    ];

    for (const [method, path] of endpoints) {
      const res = await fetch(`${baseUrl}${path}`, { method });
      assert.equal(res.status, 401, `Expected 401 on ${method} ${path}, got ${res.status}`);
    }
  });
});
