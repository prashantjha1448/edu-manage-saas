-- A2 Milestone 1: Leave requests with inclusive-range exclusion constraints per owner
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE leaves (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  teacher_id INT REFERENCES teachers(id) ON DELETE RESTRICT,
  staff_id INT REFERENCES staff(id) ON DELETE RESTRICT,
  student_id INT REFERENCES students(id) ON DELETE RESTRICT,
  applied_by_user_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  leave_type VARCHAR(20) NOT NULL
    CHECK (leave_type IN ('sick', 'casual', 'earned', 'emergency', 'other')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by INT REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((teacher_id IS NOT NULL)::int + (staff_id IS NOT NULL)::int + (student_id IS NOT NULL)::int = 1),
  CHECK (end_date >= start_date),
  CONSTRAINT excl_teacher_leave_overlap EXCLUDE USING gist (
    teacher_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
  ) WHERE (teacher_id IS NOT NULL AND status IN ('pending', 'approved')),
  CONSTRAINT excl_staff_leave_overlap EXCLUDE USING gist (
    staff_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
  ) WHERE (staff_id IS NOT NULL AND status IN ('pending', 'approved')),
  CONSTRAINT excl_student_leave_overlap EXCLUDE USING gist (
    student_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
  ) WHERE (student_id IS NOT NULL AND status IN ('pending', 'approved'))
);

CREATE INDEX idx_leaves_school_status
  ON leaves (school_id, status, start_date DESC);

CREATE INDEX idx_leaves_applicant
  ON leaves (applied_by_user_id, created_at DESC);
