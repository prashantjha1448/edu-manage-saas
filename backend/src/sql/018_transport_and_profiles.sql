-- Profile bio & Cloudinary media fields
ALTER TABLE users
  ADD COLUMN avatar_url TEXT,
  ADD COLUMN bio VARCHAR(500);

ALTER TABLE students
  ADD COLUMN photo_url TEXT;

ALTER TABLE teachers
  ADD COLUMN bio VARCHAR(500);

-- Transport: Bus routes, stops, and student transport assignments
CREATE TABLE bus_routes (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  route_name VARCHAR(100) NOT NULL,
  route_code VARCHAR(30) NOT NULL,
  vehicle_number VARCHAR(30) NOT NULL,
  driver_staff_id INT REFERENCES staff(id),
  helper_name VARCHAR(100),
  capacity INT CHECK (capacity > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, route_code)
);

CREATE TABLE bus_stops (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  route_id INT NOT NULL REFERENCES bus_routes(id),
  stop_name VARCHAR(120) NOT NULL,
  stop_order INT NOT NULL CHECK (stop_order > 0),
  pickup_time TIME NOT NULL,
  drop_time TIME NOT NULL,
  monthly_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (monthly_fee_paise >= 0),
  UNIQUE (route_id, stop_order)
);

CREATE TABLE student_bus_assignments (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  student_id INT NOT NULL REFERENCES students(id),
  academic_year_id INT NOT NULL REFERENCES academic_years(id),
  route_id INT NOT NULL REFERENCES bus_routes(id),
  stop_id INT NOT NULL REFERENCES bus_stops(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, academic_year_id)
);

CREATE INDEX idx_student_bus_route
  ON student_bus_assignments (school_id, route_id)
  WHERE is_active = TRUE;
