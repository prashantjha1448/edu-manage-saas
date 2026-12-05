-- A2 Milestone 7: Guard gate entry/exit, early checkout, and parent pickup logs
CREATE TABLE gate_logs (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  guard_staff_id INT NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
  logged_by_user_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  entry_type VARCHAR(25) NOT NULL
    CHECK (entry_type IN ('visitor_entry', 'student_late_arrival', 'student_early_exit', 'parent_pickup', 'delivery')),
  direction VARCHAR(10) NOT NULL DEFAULT 'in'
    CHECK (direction IN ('in', 'out')),
  student_id INT REFERENCES students(id) ON DELETE RESTRICT,
  parent_id INT REFERENCES parents(id) ON DELETE RESTRICT,
  person_name VARCHAR(120) NOT NULL CHECK (length(btrim(person_name)) > 0),
  person_phone VARCHAR(20),
  purpose VARCHAR(255) NOT NULL CHECK (length(btrim(purpose)) > 0),
  vehicle_number VARCHAR(30),
  badge_number VARCHAR(30),
  photo_url TEXT,
  photo_public_id VARCHAR(255),
  entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  exited_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (exited_at IS NULL OR exited_at >= entered_at),
  CHECK ((photo_url IS NULL) = (photo_public_id IS NULL)),
  CHECK (
    entry_type NOT IN ('student_late_arrival', 'student_early_exit', 'parent_pickup')
    OR student_id IS NOT NULL
  ),
  CHECK (entry_type <> 'parent_pickup' OR parent_id IS NOT NULL)
);

CREATE INDEX idx_gate_logs_school_time
  ON gate_logs (school_id, entered_at DESC);

CREATE INDEX idx_gate_logs_student
  ON gate_logs (school_id, student_id, entered_at DESC)
  WHERE student_id IS NOT NULL;

CREATE INDEX idx_gate_logs_open_visitors
  ON gate_logs (school_id, entered_at DESC)
  WHERE exited_at IS NULL;
