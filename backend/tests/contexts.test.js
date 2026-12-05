import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-1234567890';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-0987654321';

import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import {
  CONTEXT_ERROR_MESSAGE,
  createRequireContext,
} from '../src/middlewares/auth.middleware.js';
import {
  findUserContexts,
  verifyUserContextOwnership,
} from '../src/modules/auth/auth.repository.js';
import { getMyContexts } from '../src/modules/auth/auth.service.js';

describe('A1 Identity: /me/contexts & requireContext Security', () => {
  let mainServer;
  let mainBaseUrl;
  let ctxServer;
  let ctxBaseUrl;

  // In-memory fake DB fixtures mirroring teachers, students, parents, parent_student_relationships, user_school_roles
  const users = new Map([
    [1, { id: 1, name: 'Priya Sharma', email: 'priya@school.in', phone: '+919800000001', is_active: true }],
    [2, { id: 2, name: 'Rohan Verma', email: 'rohan@school.in', phone: '+919800000002', is_active: true }],
    [3, { id: 3, name: 'Inactive User', email: 'inactive@school.in', phone: '+919800000003', is_active: false }],
  ]);

  // User 1 is BOTH teacher (#10 in School 1) AND parent (#7 of student #50 in School 1)
  // User 2 is student-only (#51 in School 1)
  const ownedContexts = [
    {
      userId: 1,
      type: 'teacher',
      id: 10,
      schoolId: 1,
      employeeCode: 'TCH-010',
      roleActive: true,
    },
    {
      userId: 1,
      type: 'parent',
      id: 50,
      schoolId: 1,
      parentId: 7,
      studentId: 50,
      relationship: 'mother',
      roleActive: true,
    },
    {
      userId: 2,
      type: 'student',
      id: 51,
      schoolId: 1,
      studentId: 51,
      scholarNumber: 'SCH-051',
      roleActive: true,
    },
    {
      userId: 99,
      type: 'teacher',
      id: 11,
      schoolId: 1,
      employeeCode: 'TCH-011',
      roleActive: true,
    },
  ];

  const fakeVerifyOwnership = async ({ userId, contextType, contextId }) => {
    const match = ownedContexts.find(
      (c) =>
        c.userId === userId &&
        c.type === contextType &&
        c.id === contextId &&
        c.roleActive === true
    );
    if (!match) return null;
    const { userId: _u, roleActive: _r, ...rest } = match;
    return rest;
  };

  before(async () => {
    await new Promise((resolve) => {
      mainServer = app.listen(0, () => {
        mainBaseUrl = `http://127.0.0.1:${mainServer.address().port}`;
        resolve();
      });
    });

    const testApp = express();
    testApp.use(express.json());
    testApp.use((req, _res, next) => {
      const uid = Number(req.headers['x-test-user-id']);
      if (uid && users.has(uid)) {
        req.user = users.get(uid);
      }
      next();
    });

    const requireCtx = createRequireContext({
      verifyUserContextOwnership: fakeVerifyOwnership,
    });

    testApp.post('/ctx/any', requireCtx(), (req, res) => {
      res.json({
        success: true,
        schoolId: req.schoolId,
        context: req.context,
      });
    });

    testApp.get('/ctx/parent/child-data', requireCtx('parent'), (req, res) => {
      res.json({
        success: true,
        schoolId: req.schoolId,
        studentId: req.context.studentId,
      });
    });

    testApp.get('/ctx/teacher/only', requireCtx('teacher'), (req, res) => {
      res.json({
        success: true,
        schoolId: req.schoolId,
        context: req.context,
      });
    });

    testApp.get('/ctx/schools/:schoolId/scoped', requireCtx(), (req, res) => {
      res.json({
        success: true,
        schoolId: req.schoolId,
        context: req.context,
      });
    });

    testApp.use(errorHandler);

    await new Promise((resolve) => {
      ctxServer = testApp.listen(0, () => {
        ctxBaseUrl = `http://127.0.0.1:${ctxServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => mainServer.close(resolve));
    await new Promise((resolve) => ctxServer.close(resolve));
  });

  it('rejects unauthenticated GET /api/v1/me/contexts with 401', async () => {
    const res = await fetch(`${mainBaseUrl}/api/v1/me/contexts`);
    const body = await res.json();
    assert.equal(res.status, 401);
    assert.equal(body.success, false);
  });

  it('returns both teacher and parent contexts for a dual-role user in the same school', async () => {
    const data = await getMyContexts(1, {
      findUserById: async (id) => users.get(id) || null,
      findUserContexts: async () => ({
        teachers: [
          {
            context_id: 10,
            school_id: 1,
            school_code: 'CHH',
            school_name: 'CHH Public School',
            employee_code: 'TCH-010',
            qualification: 'M.Sc',
            specialization: 'Physics',
          },
        ],
        students: [],
        staff: [],
        parentId: 7,
        parentChildren: [
          {
            parent_id: 7,
            context_id: 50,
            student_id: 50,
            school_id: 1,
            school_code: 'CHH',
            school_name: 'CHH Public School',
            scholar_number: 'SCH-050',
            full_name: 'Aarav Sharma',
            relationship: 'mother',
            is_primary_contact: true,
            can_pickup: true,
          },
        ],
      }),
    });

    assert.equal(data.contexts.length, 2);
    assert.deepEqual(
      data.contexts.map((c) => [c.type, c.schoolId, c.contextId]),
      [
        ['teacher', 1, 10],
        ['parent', 1, 50],
      ]
    );
    assert.equal(data.profiles.teacher.length, 1);
    assert.equal(data.profiles.parent.parentId, 7);
    assert.equal(data.profiles.parent.children.length, 1);
    assert.equal(data.profiles.parent.children[0].student.id, 50);
  });

  it('rejects forged X-Context-Id and nonexistent X-Context-Id with identical 403 status and message', async () => {
    const forgedRes = await fetch(`${ctxBaseUrl}/ctx/any`, {
      method: 'POST',
      headers: {
        'x-test-user-id': '1',
        'x-context-type': 'teacher',
        'x-context-id': '11', // belongs to user 99 in same school
      },
    });
    const forgedBody = await forgedRes.json();

    const nonexistentRes = await fetch(`${ctxBaseUrl}/ctx/any`, {
      method: 'POST',
      headers: {
        'x-test-user-id': '1',
        'x-context-type': 'teacher',
        'x-context-id': '999999', // does not exist anywhere
      },
    });
    const nonexistentBody = await nonexistentRes.json();

    assert.equal(forgedRes.status, 403);
    assert.equal(nonexistentRes.status, 403);
    assert.equal(forgedBody.message, CONTEXT_ERROR_MESSAGE);
    assert.equal(nonexistentBody.message, forgedBody.message);
  });

  it('allows parent to view linked child data (200) and rejects unlinked child context with 403', async () => {
    const ownChildRes = await fetch(`${ctxBaseUrl}/ctx/parent/child-data`, {
      headers: {
        'x-test-user-id': '1',
        'x-context-type': 'parent',
        'x-context-id': '50',
      },
    });
    const ownChildBody = await ownChildRes.json();
    assert.equal(ownChildRes.status, 200);
    assert.equal(ownChildBody.schoolId, 1);
    assert.equal(ownChildBody.studentId, 50);

    const otherChildRes = await fetch(`${ctxBaseUrl}/ctx/parent/child-data`, {
      headers: {
        'x-test-user-id': '1',
        'x-context-type': 'parent',
        'x-context-id': '51', // belongs to student 51, not linked to user 1
      },
    });
    const otherChildBody = await otherChildRes.json();
    assert.equal(otherChildRes.status, 403);
    assert.equal(otherChildBody.message, CONTEXT_ERROR_MESSAGE);
  });

  it('rejects student-only user sending X-Context-Type: teacher with 403', async () => {
    const res = await fetch(`${ctxBaseUrl}/ctx/teacher/only`, {
      headers: {
        'x-test-user-id': '2', // student-only user
        'x-context-type': 'teacher',
        'x-context-id': '10',
      },
    });
    const body = await res.json();
    assert.equal(res.status, 403);
    assert.equal(body.message, CONTEXT_ERROR_MESSAGE);
  });

  it('ignores client-sent schoolId header, query, and body and sets req.schoolId from DB', async () => {
    const res = await fetch(`${ctxBaseUrl}/ctx/any?schoolId=999`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-user-id': '1',
        'x-context-type': 'teacher',
        'x-context-id': '10',
        'x-school-id': '999',
      },
      body: JSON.stringify({ schoolId: 999 }),
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.schoolId, 1);
    assert.equal(body.context.schoolId, 1);
  });

  it('rejects cross-school :schoolId mismatch (403), admin context (403), and missing headers (400)', async () => {
    const crossSchoolRes = await fetch(`${ctxBaseUrl}/ctx/schools/2/scoped`, {
      headers: {
        'x-test-user-id': '1',
        'x-context-type': 'teacher',
        'x-context-id': '10',
      },
    });
    assert.equal(crossSchoolRes.status, 403);

    const adminCtxRes = await fetch(`${ctxBaseUrl}/ctx/any`, {
      method: 'POST',
      headers: {
        'x-test-user-id': '1',
        'x-context-type': 'admin',
        'x-context-id': '1',
      },
    });
    assert.equal(adminCtxRes.status, 403);

    const missingHeadersRes = await fetch(`${ctxBaseUrl}/ctx/any`, {
      method: 'POST',
      headers: {
        'x-test-user-id': '1',
      },
    });
    assert.equal(missingHeadersRes.status, 400);
  });
});

describe('A1 Live Neon DB Context Repository Verification', () => {
  it(
    'runs real findUserContexts and verifyUserContextOwnership inside rolled-back tx (dual-role, unlinked child 403, inactive role hidden)',
    { skip: process.env.RUN_LIVE_DB_TESTS !== '1' },
    async () => {
      const client = await pool.connect();
      let liveServer;
      try {
        await client.query('BEGIN');

        const s = await client.query(
          `INSERT INTO schools (name, code) VALUES ('Tmp Context School', 'TMP-CTX-1') RETURNING id`
        );
        const schoolId = s.rows[0].id;

        const uDual = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Dual TeacherParent', '+919000000501') RETURNING id`
        );
        const uOtherParent = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Other Parent', '+919000000502') RETURNING id`
        );
        const dualUserId = uDual.rows[0].id;
        const otherParentUserId = uOtherParent.rows[0].id;

        await client.query(
          `INSERT INTO user_school_roles (user_id, school_id, role)
           VALUES ($1, $2, 'teacher'), ($1, $2, 'parent'), ($3, $2, 'parent')`,
          [dualUserId, schoolId, otherParentUserId]
        );

        const tRow = await client.query(
          `INSERT INTO teachers (school_id, user_id, employee_code)
           VALUES ($1, $2, 'TMP-CTX-T1') RETURNING id`,
          [schoolId, dualUserId]
        );
        const teacherId = tRow.rows[0].id;

        const pDual = await client.query(
          `INSERT INTO parents (user_id) VALUES ($1) RETURNING id`,
          [dualUserId]
        );
        const pOther = await client.query(
          `INSERT INTO parents (user_id) VALUES ($1) RETURNING id`,
          [otherParentUserId]
        );

        const ownChild = await client.query(
          `INSERT INTO students (school_id, scholar_number, full_name, dob, gender)
           VALUES ($1, 'TMP-CTX-C1', 'Own Child', '2014-01-01', 'female') RETURNING id`,
          [schoolId]
        );
        const otherChild = await client.query(
          `INSERT INTO students (school_id, scholar_number, full_name, dob, gender)
           VALUES ($1, 'TMP-CTX-C2', 'Other Child', '2014-02-02', 'male') RETURNING id`,
          [schoolId]
        );
        const ownChildId = ownChild.rows[0].id;
        const otherChildId = otherChild.rows[0].id;

        await client.query(
          `INSERT INTO parent_student_relationships (parent_id, student_id, relationship, is_primary_contact)
           VALUES ($1, $2, 'mother', TRUE), ($3, $4, 'father', TRUE)`,
          [pDual.rows[0].id, ownChildId, pOther.rows[0].id, otherChildId]
        );

        // Start a mini Express app backed by the rolled-back PG tx client
        const liveApp = express();
        liveApp.use((req, _res, next) => {
          req.user = { id: dualUserId, is_active: true };
          next();
        });
        const requireLiveCtx = createRequireContext({
          verifyUserContextOwnership: (args) => verifyUserContextOwnership(args, client),
        });
        liveApp.get('/live-ctx', requireLiveCtx(), (req, res) => {
          res.json({ success: true, schoolId: req.schoolId, context: req.context });
        });
        liveApp.use(errorHandler);

        let liveBaseUrl;
        await new Promise((resolve) => {
          liveServer = liveApp.listen(0, () => {
            liveBaseUrl = `http://127.0.0.1:${liveServer.address().port}`;
            resolve();
          });
        });

        // 1. Dual-role user gets BOTH teacher and parent contexts from real SQL
        const ctxData = await getMyContexts(dualUserId, {
          findUserById: async () => ({
            id: dualUserId,
            name: 'Tmp Dual TeacherParent',
            email: null,
            phone: '+919000000501',
            is_active: true,
          }),
          findUserContexts: (uid) => findUserContexts(uid, client),
        });
        assert.equal(ctxData.contexts.length, 2);
        assert.deepEqual(
          ctxData.contexts.map((c) => [c.type, c.schoolId, c.contextId]),
          [
            ['teacher', schoolId, teacherId],
            ['parent', schoolId, ownChildId],
          ]
        );

        // 2. Unlinked child returns 403 via real verifyUserContextOwnership -> requireContext
        const unlinkedRes = await fetch(`${liveBaseUrl}/live-ctx`, {
          headers: {
            'x-context-type': 'parent',
            'x-context-id': String(otherChildId),
          },
        });
        const unlinkedBody = await unlinkedRes.json();
        assert.equal(unlinkedRes.status, 403);
        assert.equal(unlinkedBody.message, CONTEXT_ERROR_MESSAGE);

        // 3. Deactivated teacher role inside SAVEPOINT is omitted from findUserContexts & rejected (403)
        await client.query('SAVEPOINT sp_inactive_role');
        await client.query(
          `UPDATE user_school_roles
           SET is_active = FALSE
           WHERE user_id = $1 AND school_id = $2 AND role = 'teacher'`,
          [dualUserId, schoolId]
        );

        const afterDeactivate = await findUserContexts(dualUserId, client);
        assert.equal(afterDeactivate.teachers.length, 0);
        assert.equal(afterDeactivate.parentChildren.length, 1);

        const inactiveRes = await fetch(`${liveBaseUrl}/live-ctx`, {
          headers: {
            'x-context-type': 'teacher',
            'x-context-id': String(teacherId),
          },
        });
        assert.equal(inactiveRes.status, 403);
        await client.query('ROLLBACK TO SAVEPOINT sp_inactive_role');
      } finally {
        if (liveServer) {
          await new Promise((resolve) => liveServer.close(resolve));
        }
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );
});
