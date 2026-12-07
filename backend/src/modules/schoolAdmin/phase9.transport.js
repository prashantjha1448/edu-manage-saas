import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import { assertInSchool, paginatedResponse, parseListQuery, writeAdminAudit } from './shared.js';

const router = Router({ mergeParams: true });
router.use(
  requireFeature('transport'),
  requireAnyPermission(
    'transport.view',
    'transport.routes.manage',
    'transport.vehicles.manage',
    'transport.fuel.manage',
    'transport.drivers.manage',
    'transport.reports.view',
    'transport.manage'
  )
);

const routeSchema = z.object({
  routeName: z.string().trim().min(2).max(100),
  routeCode: z.string().trim().min(2).max(30),
  vehicleNumber: z.string().trim().min(2).max(30),
  driverStaffId: z.coerce.number().int().positive().nullable().optional(),
  guardStaffId: z.coerce.number().int().positive().nullable().optional(),
  helperName: z.string().trim().max(100).nullable().optional(),
  capacity: z.coerce.number().int().positive().nullable().optional(),
  routeFeePaise: z.coerce.number().int().min(0).default(0),
});

const stopSchema = z.object({
  stopName: z.string().trim().min(2).max(120),
  stopOrder: z.coerce.number().int().positive(),
  pickupTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  dropTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  monthlyFeePaise: z.coerce.number().int().min(0).default(0),
});

const assignStudentSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  academicYearId: z.coerce.number().int().positive(),
  routeId: z.coerce.number().int().positive(),
  stopId: z.coerce.number().int().positive(),
  createTransportFeeInvoice: z.boolean().default(false),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

router.get('/routes', async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE br.school_id = $1';
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (br.route_name ILIKE $${params.length} OR br.route_code ILIKE $${params.length} OR br.vehicle_number ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM bus_routes br ${where}`, params),
    pool.query(
      `SELECT br.*, d.full_name AS driver_name, g.full_name AS guard_name,
              (SELECT COUNT(*)::int FROM bus_stops bs WHERE bs.route_id = br.id) AS stops_count,
              (SELECT COUNT(*)::int FROM student_bus_assignments sba WHERE sba.route_id = br.id AND sba.is_active = TRUE) AS assigned_students
       FROM bus_routes br
       LEFT JOIN staff d ON d.id = br.driver_staff_id
       LEFT JOIN staff g ON g.id = br.guard_staff_id
       ${where}
       ORDER BY br.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/routes', async (req, res) => {
  const body = routeSchema.parse(req.body);
  if (body.driverStaffId) await assertInSchool('staff', body.driverStaffId, req.schoolId, 'Driver');
  if (body.guardStaffId) await assertInSchool('staff', body.guardStaffId, req.schoolId, 'Guard');
  const { rows } = await pool.query(
    `INSERT INTO bus_routes
      (school_id, route_name, route_code, vehicle_number, driver_staff_id, guard_staff_id, helper_name, capacity, route_fee_paise)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [
      req.schoolId,
      body.routeName,
      body.routeCode.toUpperCase(),
      body.vehicleNumber.toUpperCase(),
      body.driverStaffId ?? null,
      body.guardStaffId ?? null,
      body.helperName ?? null,
      body.capacity ?? null,
      body.routeFeePaise,
    ]
  );
  await writeAdminAudit({ req, entityType: 'bus_route', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.patch('/routes/:routeId', async (req, res) => {
  const routeId = Number(req.params.routeId);
  await assertInSchool('bus_routes', routeId, req.schoolId, 'Bus route');
  const body = routeSchema.partial().extend({ isActive: z.boolean().optional() }).parse(req.body);
  const { rows } = await pool.query(
    `UPDATE bus_routes
     SET route_name = COALESCE($3, route_name),
         vehicle_number = COALESCE($4, vehicle_number),
         driver_staff_id = CASE WHEN $5::boolean THEN $6 ELSE driver_staff_id END,
         guard_staff_id = CASE WHEN $7::boolean THEN $8 ELSE guard_staff_id END,
         capacity = COALESCE($9, capacity),
         route_fee_paise = COALESCE($10, route_fee_paise),
         is_active = COALESCE($11, is_active)
     WHERE id = $1 AND school_id = $2 RETURNING *`,
    [
      routeId,
      req.schoolId,
      body.routeName ?? null,
      body.vehicleNumber?.toUpperCase() ?? null,
      Object.hasOwn(body, 'driverStaffId'),
      body.driverStaffId ?? null,
      Object.hasOwn(body, 'guardStaffId'),
      body.guardStaffId ?? null,
      body.capacity ?? null,
      body.routeFeePaise ?? null,
      body.isActive ?? null,
    ]
  );
  await writeAdminAudit({ req, entityType: 'bus_route', entityId: routeId, action: 'update', metadata: body });
  res.json({ success: true, data: rows[0] });
});

router.get('/routes/:routeId/stops', async (req, res) => {
  const routeId = Number(req.params.routeId);
  await assertInSchool('bus_routes', routeId, req.schoolId, 'Bus route');
  const { rows } = await pool.query(
    `SELECT * FROM bus_stops WHERE school_id = $1 AND route_id = $2 ORDER BY stop_order ASC`,
    [req.schoolId, routeId]
  );
  res.json({ success: true, data: rows });
});

router.post('/routes/:routeId/stops', async (req, res) => {
  const routeId = Number(req.params.routeId);
  await assertInSchool('bus_routes', routeId, req.schoolId, 'Bus route');
  const body = stopSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO bus_stops (school_id, route_id, stop_name, stop_order, pickup_time, drop_time, monthly_fee_paise)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [req.schoolId, routeId, body.stopName, body.stopOrder, body.pickupTime, body.dropTime, body.monthlyFeePaise]
  );
  await writeAdminAudit({ req, entityType: 'bus_stop', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.delete('/stops/:stopId', async (req, res) => {
  const stopId = Number(req.params.stopId);
  await assertInSchool('bus_stops', stopId, req.schoolId, 'Bus stop');
  await pool.query('DELETE FROM bus_stops WHERE id = $1 AND school_id = $2', [stopId, req.schoolId]);
  await writeAdminAudit({ req, entityType: 'bus_stop', entityId: stopId, action: 'delete' });
  res.json({ success: true, message: 'Stop removed' });
});

// ── Student-Route Mapping & Transport Fee Link ──
router.get('/assignments', async (req, res) => {
  const { page, limit, offset } = parseListQuery(req.query);
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM student_bus_assignments WHERE school_id = $1`, [req.schoolId]),
    pool.query(
      `SELECT sba.*, s.full_name AS student_name, s.scholar_number,
              br.route_name, br.route_code, br.vehicle_number,
              bs.stop_name, bs.monthly_fee_paise
       FROM student_bus_assignments sba
       JOIN students s ON s.id = sba.student_id
       JOIN bus_routes br ON br.id = sba.route_id
       JOIN bus_stops bs ON bs.id = sba.stop_id
       WHERE sba.school_id = $1
       ORDER BY sba.assigned_at DESC
       LIMIT $2 OFFSET $3`,
      [req.schoolId, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/assignments', async (req, res) => {
  const body = assignStudentSchema.parse(req.body);
  await assertInSchool('students', body.studentId, req.schoolId, 'Student');
  const route = await assertInSchool('bus_routes', body.routeId, req.schoolId, 'Bus route');
  const stop = await assertInSchool('bus_stops', body.stopId, req.schoolId, 'Bus stop');
  if (stop.route_id !== route.id) throw new ApiError(400, 'Selected stop does not belong to selected route');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO student_bus_assignments (school_id, student_id, academic_year_id, route_id, stop_id, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       ON CONFLICT (student_id, academic_year_id) DO UPDATE
         SET route_id = EXCLUDED.route_id, stop_id = EXCLUDED.stop_id, is_active = TRUE, assigned_at = NOW()
       RETURNING *`,
      [req.schoolId, body.studentId, body.academicYearId, body.routeId, body.stopId]
    );

    let linkedInvoice = null;
    const feeAmount = Number(stop.monthly_fee_paise || route.route_fee_paise || 0);
    if (body.createTransportFeeInvoice && feeAmount > 0) {
      const enrRes = await client.query(
        `SELECT id, class_id FROM enrollments WHERE school_id = $1 AND student_id = $2 AND academic_year_id = $3 AND status = 'active' LIMIT 1`,
        [req.schoolId, body.studentId, body.academicYearId]
      );
      if (enrRes.rows[0]) {
        const fsRes = await client.query(
          `INSERT INTO fee_structures (school_id, academic_year_id, class_id, name, amount_paise, frequency)
           VALUES ($1, $2, $3, 'Transport Fee', $4, 'monthly')
           ON CONFLICT (school_id, academic_year_id, class_id, name) DO UPDATE SET amount_paise = EXCLUDED.amount_paise
           RETURNING id`,
          [req.schoolId, body.academicYearId, enrRes.rows[0].class_id, feeAmount]
        );
        const periodLabel = `Transport-${new Date().toISOString().slice(0, 7)}`;
        const dueDate = body.dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
        const sfRes = await client.query(
          `INSERT INTO student_fees
            (school_id, student_id, enrollment_id, fee_structure_id, period_label, base_amount_paise, due_date, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
           ON CONFLICT (enrollment_id, fee_structure_id, period_label) DO NOTHING
           RETURNING *`,
          [req.schoolId, body.studentId, enrRes.rows[0].id, fsRes.rows[0].id, periodLabel, feeAmount, dueDate]
        );
        linkedInvoice = sfRes.rows[0] || null;
      }
    }

    await writeAdminAudit({ req, entityType: 'student_bus_assignment', entityId: rows[0].id, action: 'assign', metadata: body }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: { assignment: rows[0], linkedInvoice } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

export default router;
