import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';

export const createBusRoute = async ({
  schoolId,
  routeName,
  routeCode,
  vehicleNumber,
  driverStaffId = null,
  helperName = null,
  capacity = null,
}) => {
  if (driverStaffId !== null) {
    const driverRes = await pool.query(
      `SELECT id FROM staff
       WHERE id = $1 AND school_id = $2 AND staff_type = 'driver' AND status = 'active'`,
      [driverStaffId, schoolId]
    );
    if (!driverRes.rows[0]) {
      throw new ApiError(400, 'Active driver not found in this school');
    }
  }

  const { rows } = await pool.query(
    `INSERT INTO bus_routes (
       school_id, route_name, route_code, vehicle_number, driver_staff_id, helper_name, capacity
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [schoolId, routeName, routeCode, vehicleNumber, driverStaffId, helperName, capacity]
  );
  return rows[0];
};

export const findRoutesWithStops = async (schoolId) => {
  const routesRes = await pool.query(
    `SELECT br.*, st.full_name AS driver_name, st.phone AS driver_phone
     FROM bus_routes br
     LEFT JOIN staff st ON st.id = br.driver_staff_id
     WHERE br.school_id = $1 AND br.is_active = TRUE
     ORDER BY br.route_name ASC`,
    [schoolId]
  );

  const stopsRes = await pool.query(
    `SELECT * FROM bus_stops
     WHERE school_id = $1
     ORDER BY route_id ASC, stop_order ASC`,
    [schoolId]
  );

  const stopsByRoute = new Map();
  for (const stop of stopsRes.rows) {
    const list = stopsByRoute.get(stop.route_id) || [];
    list.push(stop);
    stopsByRoute.set(stop.route_id, list);
  }

  return routesRes.rows.map((route) => ({
    ...route,
    stops: stopsByRoute.get(route.id) || [],
  }));
};

export const addBusStop = async ({
  schoolId,
  routeId,
  stopName,
  stopOrder,
  pickupTime,
  dropTime,
  monthlyFeePaise = 0,
}) => {
  const routeRes = await pool.query(
    `SELECT id FROM bus_routes WHERE id = $1 AND school_id = $2 AND is_active = TRUE`,
    [routeId, schoolId]
  );
  if (!routeRes.rows[0]) {
    throw new ApiError(404, 'Active bus route not found in this school');
  }

  const { rows } = await pool.query(
    `INSERT INTO bus_stops (
       school_id, route_id, stop_name, stop_order, pickup_time, drop_time, monthly_fee_paise
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [schoolId, routeId, stopName, stopOrder, pickupTime, dropTime, monthlyFeePaise]
  );
  return rows[0];
};

export const assignStudentToBusTx = async ({
  schoolId,
  studentId,
  academicYearId,
  routeId,
  stopId,
}) => {
  const studentRes = await pool.query(
    `SELECT id FROM students WHERE id = $1 AND school_id = $2 AND status = 'active'`,
    [studentId, schoolId]
  );
  if (!studentRes.rows[0]) {
    throw new ApiError(404, 'Active student not found in this school');
  }

  const yearRes = await pool.query(
    `SELECT id FROM academic_years WHERE id = $1 AND school_id = $2`,
    [academicYearId, schoolId]
  );
  if (!yearRes.rows[0]) {
    throw new ApiError(400, 'Academic year does not belong to this school');
  }

  const stopRes = await pool.query(
    `SELECT bs.id
     FROM bus_stops bs
     JOIN bus_routes br ON br.id = bs.route_id
     WHERE bs.id = $1 AND bs.route_id = $2 AND bs.school_id = $3 AND br.is_active = TRUE`,
    [stopId, routeId, schoolId]
  );
  if (!stopRes.rows[0]) {
    throw new ApiError(400, 'Bus stop does not belong to selected active route in this school');
  }

  const { rows } = await pool.query(
    `INSERT INTO student_bus_assignments (
       school_id, student_id, academic_year_id, route_id, stop_id, is_active
     )
     VALUES ($1, $2, $3, $4, $5, TRUE)
     ON CONFLICT (student_id, academic_year_id)
     DO UPDATE SET
       route_id = EXCLUDED.route_id,
       stop_id = EXCLUDED.stop_id,
       is_active = TRUE,
       assigned_at = NOW()
     RETURNING *`,
    [schoolId, studentId, academicYearId, routeId, stopId]
  );
  return rows[0];
};

export const findStudentBusAssignment = async ({ schoolId, studentId }) => {
  const { rows } = await pool.query(
    `SELECT sba.id, sba.academic_year_id, ay.name AS academic_year_name,
            br.route_name, br.route_code, br.vehicle_number, br.helper_name,
            st.full_name AS driver_name, st.phone AS driver_phone,
            bs.stop_name, bs.pickup_time, bs.drop_time, bs.monthly_fee_paise
     FROM student_bus_assignments sba
     JOIN academic_years ay ON ay.id = sba.academic_year_id
     JOIN bus_routes br ON br.id = sba.route_id
     JOIN bus_stops bs ON bs.id = sba.stop_id
     LEFT JOIN staff st ON st.id = br.driver_staff_id
     WHERE sba.school_id = $1 AND sba.student_id = $2 AND sba.is_active = TRUE
     ORDER BY ay.start_date DESC
     LIMIT 1`,
    [schoolId, studentId]
  );
  return rows[0] || null;
};
