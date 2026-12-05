import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { errorHandler } from '../src/middlewares/errorHandler.js';
import { pool } from '../src/config/db.js';

const rangesOverlapInclusive = (aStart, aEnd, bStart, bEnd) =>
  aStart <= bEnd && aEnd >= bStart;

describe('Leaves: Inclusive Date Overlap & PostgreSQL 23P01 Mapping', () => {
  it('detects overlapping inclusive date ranges including single-day boundary touch', () => {
    assert.equal(rangesOverlapInclusive('2026-12-05', '2026-12-07', '2026-12-06', '2026-12-08'), true);
    assert.equal(rangesOverlapInclusive('2026-12-05', '2026-12-07', '2026-12-07', '2026-12-09'), true);
    assert.equal(rangesOverlapInclusive('2026-12-05', '2026-12-05', '2026-12-05', '2026-12-05'), true);
    assert.equal(rangesOverlapInclusive('2026-12-05', '2026-12-07', '2026-12-08', '2026-12-10'), false);
  });

  it('maps PostgreSQL exclusion_violation (23P01) to HTTP 409 Conflict', () => {
    let statusCode = null;
    let body = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
      },
    };

    const pgErr = new Error('conflicting key value violates exclusion constraint');
    pgErr.code = '23P01';
    errorHandler(pgErr, {}, res, () => {});

    assert.equal(statusCode, 409);
    assert.match(body.message, /overlapping/i);
  });

  it(
    'rejects overlapping pending/approved leaves for teacher, staff, and student inside rolled-back tx',
    { skip: process.env.RUN_LIVE_DB_TESTS !== '1' },
    async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const s = await client.query(
          `INSERT INTO schools (name, code) VALUES ('Tmp Leave School', 'TMP-LV-1') RETURNING id`
        );
        const schoolId = s.rows[0].id;

        const uTeacher = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Teacher', '+919000000091') RETURNING id`
        );
        const uParent = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Parent', '+919000000092') RETURNING id`
        );

        const teacher = await client.query(
          `INSERT INTO teachers (school_id, user_id, employee_code)
           VALUES ($1, $2, 'TMP-EMP-1') RETURNING id`,
          [schoolId, uTeacher.rows[0].id]
        );
        const staff = await client.query(
          `INSERT INTO staff (school_id, full_name, staff_type, employee_code)
           VALUES ($1, 'Tmp Driver', 'driver', 'TMP-DRV-1') RETURNING id`,
          [schoolId]
        );
        const student = await client.query(
          `INSERT INTO students (school_id, scholar_number, full_name, dob, gender)
           VALUES ($1, 'TMP-STU-1', 'Tmp Student', '2015-01-01', 'male') RETURNING id`,
          [schoolId]
        );

        // 1. Teacher overlap check (Dec 5-7 vs Dec 6-8)
        await client.query(
          `INSERT INTO leaves (school_id, teacher_id, applied_by_user_id, leave_type, start_date, end_date, reason)
           VALUES ($1, $2, $3, 'casual', '2026-12-05', '2026-12-07', 'Family event')`,
          [schoolId, teacher.rows[0].id, uTeacher.rows[0].id]
        );
        await client.query('SAVEPOINT sp_teacher_overlap');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO leaves (school_id, teacher_id, applied_by_user_id, leave_type, start_date, end_date, reason)
               VALUES ($1, $2, $3, 'sick', '2026-12-06', '2026-12-08', 'Fever')`,
              [schoolId, teacher.rows[0].id, uTeacher.rows[0].id]
            ),
          { code: '23P01' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_teacher_overlap');

        // 2. Staff overlap check (Dec 10-12 vs Dec 12-13 inclusive boundary touch)
        await client.query(
          `INSERT INTO leaves (school_id, staff_id, applied_by_user_id, leave_type, start_date, end_date, reason)
           VALUES ($1, $2, $3, 'casual', '2026-12-10', '2026-12-12', 'Personal')`,
          [schoolId, staff.rows[0].id, uTeacher.rows[0].id]
        );
        await client.query('SAVEPOINT sp_staff_overlap');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO leaves (school_id, staff_id, applied_by_user_id, leave_type, start_date, end_date, reason)
               VALUES ($1, $2, $3, 'emergency', '2026-12-12', '2026-12-13', 'Urgent')`,
              [schoolId, staff.rows[0].id, uTeacher.rows[0].id]
            ),
          { code: '23P01' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_staff_overlap');

        // 3. Student overlap check (Dec 15-17 vs Dec 14-15)
        await client.query(
          `INSERT INTO leaves (school_id, student_id, applied_by_user_id, leave_type, start_date, end_date, reason)
           VALUES ($1, $2, $3, 'sick', '2026-12-15', '2026-12-17', 'Flu')`,
          [schoolId, student.rows[0].id, uParent.rows[0].id]
        );
        await client.query('SAVEPOINT sp_student_overlap');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO leaves (school_id, student_id, applied_by_user_id, leave_type, start_date, end_date, reason)
               VALUES ($1, $2, $3, 'casual', '2026-12-14', '2026-12-15', 'Travel')`,
              [schoolId, student.rows[0].id, uParent.rows[0].id]
            ),
          { code: '23P01' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_student_overlap');
      } finally {
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );
});
