import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { pool } from '../src/config/db.js';

describe('Salary Slips: Constraints & Partial Period Uniqueness', () => {
  it(
    'enforces net_paise, exclusive owner, paid metadata, and cancelled-aware period uniqueness inside rolled-back tx',
    { skip: process.env.RUN_LIVE_DB_TESTS !== '1' },
    async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const s = await client.query(
          `INSERT INTO schools (name, code) VALUES ('Tmp Salary School', 'TMP-SAL-1') RETURNING id`
        );
        const schoolId = s.rows[0].id;

        const uAdmin = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Admin', '+919000000101') RETURNING id`
        );
        const uTeacher = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Salary Teacher', '+919000000102') RETURNING id`
        );

        const teacher = await client.query(
          `INSERT INTO teachers (school_id, user_id, employee_code)
           VALUES ($1, $2, 'TMP-SAL-T1') RETURNING id`,
          [schoolId, uTeacher.rows[0].id]
        );
        const staff = await client.query(
          `INSERT INTO staff (school_id, full_name, staff_type, employee_code)
           VALUES ($1, 'Tmp Salary Clerk', 'clerk', 'TMP-SAL-S1') RETURNING id`,
          [schoolId]
        );

        const adminId = uAdmin.rows[0].id;
        const teacherId = teacher.rows[0].id;
        const staffId = staff.rows[0].id;

        // 1. Wrong net_paise must be rejected (23514 check_violation)
        await client.query('SAVEPOINT sp_bad_net');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO salary_slips (
                 school_id, teacher_id, slip_number, salary_year, salary_month,
                 basic_paise, allowances_paise, deductions_paise, net_paise, generated_by
               ) VALUES ($1, $2, 'SAL-ERR-NET', 2026, 12, 5000000, 500000, 200000, 5000000, $3)`,
              [schoolId, teacherId, adminId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_bad_net');

        // 2. Both teacher_id and staff_id set must be rejected (23514 check_violation)
        await client.query('SAVEPOINT sp_dual_owner');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO salary_slips (
                 school_id, teacher_id, staff_id, slip_number, salary_year, salary_month,
                 basic_paise, allowances_paise, deductions_paise, net_paise, generated_by
               ) VALUES ($1, $2, $3, 'SAL-ERR-OWN', 2026, 12, 3000000, 0, 0, 3000000, $4)`,
              [schoolId, teacherId, staffId, adminId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dual_owner');

        // 3a. status='paid' with payment_mode NULL must be rejected (23514)
        await client.query('SAVEPOINT sp_paid_no_mode');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO salary_slips (
                 school_id, teacher_id, slip_number, salary_year, salary_month,
                 basic_paise, allowances_paise, deductions_paise, net_paise,
                 status, payment_mode, payment_reference, paid_at, generated_by
               ) VALUES ($1, $2, 'SAL-ERR-MODE', 2026, 12, 4000000, 0, 0, 4000000,
                         'paid', NULL, 'UTR-9988', NOW(), $3)`,
              [schoolId, teacherId, adminId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_paid_no_mode');

        // 3b. status='paid' with paid_at NULL must be rejected (23514)
        await client.query('SAVEPOINT sp_paid_no_time');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO salary_slips (
                 school_id, staff_id, slip_number, salary_year, salary_month,
                 basic_paise, allowances_paise, deductions_paise, net_paise,
                 status, payment_mode, payment_reference, paid_at, generated_by
               ) VALUES ($1, $2, 'SAL-ERR-TIME', 2026, 12, 2500000, 0, 0, 2500000,
                         'paid', 'bank_transfer', 'UTR-9989', NULL, $3)`,
              [schoolId, staffId, adminId]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_paid_no_time');

        // 4. Same teacher + same month duplicate active slip rejected (23505),
        //    but allowed once first slip is cancelled
        const firstSlip = await client.query(
          `INSERT INTO salary_slips (
             school_id, teacher_id, slip_number, salary_year, salary_month,
             basic_paise, allowances_paise, deductions_paise, net_paise,
             status, generated_by
           ) VALUES ($1, $2, 'SAL-2026-11-001', 2026, 11, 5000000, 500000, 200000, 5300000,
                     'issued', $3)
           RETURNING id`,
          [schoolId, teacherId, adminId]
        );

        await client.query('SAVEPOINT sp_dup_active_slip');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO salary_slips (
                 school_id, teacher_id, slip_number, salary_year, salary_month,
                 basic_paise, allowances_paise, deductions_paise, net_paise,
                 status, generated_by
               ) VALUES ($1, $2, 'SAL-2026-11-002', 2026, 11, 5000000, 500000, 200000, 5300000,
                         'draft', $3)`,
              [schoolId, teacherId, adminId]
            ),
          { code: '23505' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dup_active_slip');

        await client.query(
          `UPDATE salary_slips SET status = 'cancelled', updated_at = NOW() WHERE id = $1`,
          [firstSlip.rows[0].id]
        );

        const reissuedSlip = await client.query(
          `INSERT INTO salary_slips (
             school_id, teacher_id, slip_number, salary_year, salary_month,
             basic_paise, allowances_paise, deductions_paise, net_paise,
             status, generated_by
           ) VALUES ($1, $2, 'SAL-2026-11-003', 2026, 11, 5000000, 600000, 200000, 5400000,
                     'issued', $3)
           RETURNING id, status`,
          [schoolId, teacherId, adminId]
        );
        assert.equal(reissuedSlip.rows[0].status, 'issued');
      } finally {
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );
});
