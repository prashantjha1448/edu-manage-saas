-- A2 Milestone 6: Driver bus trips and per-student boarding/drop logs
CREATE TABLE bus_trips (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  route_id INT NOT NULL REFERENCES bus_routes(id) ON DELETE RESTRICT,
  driver_staff_id INT NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
  trip_date DATE NOT NULL DEFAULT CURRENT_DATE,
  trip_type VARCHAR(20) NOT NULL CHECK (trip_type IN ('pickup', 'drop')),
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  start_notes TEXT,
  end_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ended_at IS NULL OR started_at IS NULL OR ended_at >= started_at),
  CHECK (status <> 'in_progress' OR started_at IS NOT NULL),
  CHECK (status <> 'completed' OR (started_at IS NOT NULL AND ended_at IS NOT NULL))
);

CREATE UNIQUE INDEX uq_bus_trips_route_date_type
  ON bus_trips (school_id, route_id, trip_date, trip_type)
  WHERE status <> 'cancelled';

CREATE INDEX idx_bus_trips_driver_date
  ON bus_trips (school_id, driver_staff_id, trip_date DESC, status);

CREATE TABLE bus_trip_logs (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  trip_id BIGINT NOT NULL REFERENCES bus_trips(id) ON DELETE RESTRICT,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  stop_id INT REFERENCES bus_stops(id) ON DELETE RESTRICT,
  boarding_status VARCHAR(20) NOT NULL
    CHECK (boarding_status IN ('boarded', 'dropped', 'absent')),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  notes VARCHAR(255),
  UNIQUE (trip_id, student_id)
);

CREATE INDEX idx_bus_trip_logs_student
  ON bus_trip_logs (school_id, student_id, recorded_at DESC);
