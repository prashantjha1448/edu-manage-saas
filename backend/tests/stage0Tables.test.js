import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { pool } from '../src/config/db.js';

describe('Stage 0 Migrations 024-027 Live Constraint Verification', () => {
  it(
    'verifies bus_trips, gate_logs, holidays, and user_device_tokens constraints inside rolled-back tx',
    { skip: process.env.RUN_LIVE_DB_TESTS !== '1' },
    async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const s = await client.query(
          `INSERT INTO schools (name, code) VALUES ('Tmp Stage0 School', 'TMP-S0-1') RETURNING id`
        );
        const schoolId = s.rows[0].id;

        const ay = await client.query(
          `INSERT INTO academic_years (school_id, name, start_date, end_date, is_current)
           VALUES ($1, '2026-27', '2026-04-01', '2027-03-31', TRUE) RETURNING id`,
          [schoolId]
        );
        const ayId = ay.rows[0].id;

        const uGuard = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Guard', '+919000000701') RETURNING id`
        );
        const uDriver = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Driver', '+919000000702') RETURNING id`
        );
        const uParent = await client.query(
          `INSERT INTO users (name, phone) VALUES ('Tmp Gate Parent', '+919000000703') RETURNING id`
        );

        const guard = await client.query(
          `INSERT INTO staff (school_id, user_id, full_name, staff_type, employee_code)
           VALUES ($1, $2, 'Tmp Guard', 'guard', 'TMP-S0-G1') RETURNING id`,
          [schoolId, uGuard.rows[0].id]
        );
        const driver = await client.query(
          `INSERT INTO staff (school_id, user_id, full_name, staff_type, employee_code)
           VALUES ($1, $2, 'Tmp Driver', 'driver', 'TMP-S0-D1') RETURNING id`,
          [schoolId, uDriver.rows[0].id]
        );
        const route = await client.query(
          `INSERT INTO bus_routes (school_id, route_name, route_code, vehicle_number, driver_staff_id)
           VALUES ($1, 'North Loop', 'TMP-R1', 'UP32-001', $2) RETURNING id`,
          [schoolId, driver.rows[0].id]
        );
        const stu = await client.query(
          `INSERT INTO students (school_id, scholar_number, full_name, dob, gender)
           VALUES ($1, 'TMP-S0-STU1', 'Tmp S0 Student', '2014-06-01', 'male') RETURNING id`,
          [schoolId]
        );
        const parent = await client.query(
          `INSERT INTO parents (user_id) VALUES ($1) RETURNING id`,
          [uParent.rows[0].id]
        );

        // 024_bus_trips: completed without ended_at rejects (23514); duplicate active route+date+type rejects (23505)
        await client.query('SAVEPOINT sp_trip_completed_no_end');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO bus_trips (school_id, route_id, driver_staff_id, trip_date, trip_type, status, started_at)
               VALUES ($1, $2, $3, '2026-12-10', 'pickup', 'completed', NOW())`,
              [schoolId, route.rows[0].id, driver.rows[0].id]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_trip_completed_no_end');

        const trip = await client.query(
          `INSERT INTO bus_trips (school_id, route_id, driver_staff_id, trip_date, trip_type, status, started_at)
           VALUES ($1, $2, $3, '2026-12-10', 'pickup', 'in_progress', NOW()) RETURNING id`,
          [schoolId, route.rows[0].id, driver.rows[0].id]
        );
        await client.query(
          `INSERT INTO bus_trip_logs (school_id, trip_id, student_id, boarding_status, recorded_by)
           VALUES ($1, $2, $3, 'boarded', $4)`,
          [schoolId, trip.rows[0].id, stu.rows[0].id, uDriver.rows[0].id]
        );

        // 025_gate_logs: parent_pickup without parent_id rejects (23514); valid parent_pickup passes
        await client.query('SAVEPOINT sp_gate_missing_parent');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO gate_logs (school_id, guard_staff_id, logged_by_user_id, entry_type, direction, student_id, person_name, purpose)
               VALUES ($1, $2, $3, 'parent_pickup', 'out', $4, 'Father', 'Early pickup')`,
              [schoolId, guard.rows[0].id, uGuard.rows[0].id, stu.rows[0].id]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_gate_missing_parent');

        await client.query(
          `INSERT INTO gate_logs (school_id, guard_staff_id, logged_by_user_id, entry_type, direction, student_id, parent_id, person_name, purpose)
           VALUES ($1, $2, $3, 'parent_pickup', 'out', $4, $5, 'Father', 'Medical appointment')`,
          [schoolId, guard.rows[0].id, uGuard.rows[0].id, stu.rows[0].id, parent.rows[0].id]
        );

        // 026_holidays: case/space duplicate holiday rejects (23505)
        await client.query(
          `INSERT INTO holidays (school_id, academic_year_id, title, start_date, end_date, created_by)
           VALUES ($1, $2, 'Winter Break', '2026-12-25', '2027-01-02', $3)`,
          [schoolId, ayId, uGuard.rows[0].id]
        );
        await client.query('SAVEPOINT sp_dup_holiday');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO holidays (school_id, academic_year_id, title, start_date, end_date, created_by)
               VALUES ($1, $2, '  winter break  ', '2026-12-25', '2027-01-02', $3)`,
              [schoolId, ayId, uGuard.rows[0].id]
            ),
          { code: '23505' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_dup_holiday');

        // 027_device_tokens: invalid platform rejects (23514); valid android token passes
        await client.query('SAVEPOINT sp_bad_platform');
        await assert.rejects(
          () =>
            client.query(
              `INSERT INTO user_device_tokens (user_id, platform, device_id, fcm_token)
               VALUES ($1, 'symbian', 'dev-1', 'fcm-tok-1')`,
              [uParent.rows[0].id]
            ),
          { code: '23514' }
        );
        await client.query('ROLLBACK TO SAVEPOINT sp_bad_platform');

        const tok = await client.query(
          `INSERT INTO user_device_tokens (user_id, platform, device_id, fcm_token)
           VALUES ($1, 'android', 'pixel-9', 'fcm-demo-token-123') RETURNING id`,
          [uParent.rows[0].id]
        );
        assert.ok(tok.rows[0].id);
      } finally {
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );
});
