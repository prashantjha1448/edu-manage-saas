-- Phase 3: Student attendance tied to active enrollment & calendar date
CREATE TABLE student_attendance (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  student_id INT NOT NULL REFERENCES students(id),
  enrollment_id INT NOT NULL REFERENCES enrollments(id),
  attendance_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL
    CHECK (status IN ('present', 'absent', 'late', 'half_day', 'excused')),
  remarks TEXT,
  marked_by INT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, attendance_date)
);

CREATE INDEX idx_student_attendance_school_date
  ON student_attendance (school_id, attendance_date);

CREATE INDEX idx_student_attendance_enrollment_date
  ON student_attendance (enrollment_id, attendance_date DESC);

-- Phase 3: Unified employee attendance (teachers + guards/drivers/clerks) via exclusive FK arc
CREATE TABLE employee_attendance (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  teacher_id INT REFERENCES teachers(id),
  staff_id INT REFERENCES staff(id),
  attendance_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL
    CHECK (status IN ('present', 'absent', 'late', 'half_day', 'on_leave')),
  check_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  remarks TEXT,
  marked_by INT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((teacher_id IS NOT NULL)::int + (staff_id IS NOT NULL)::int = 1),
  CHECK (check_out_at IS NULL OR check_in_at IS NULL OR check_out_at >= check_in_at)
);

CREATE UNIQUE INDEX idx_emp_att_teacher_date
  ON employee_attendance (teacher_id, attendance_date)
  WHERE teacher_id IS NOT NULL;

CREATE UNIQUE INDEX idx_emp_att_staff_date
  ON employee_attendance (staff_id, attendance_date)
  WHERE staff_id IS NOT NULL;

CREATE INDEX idx_emp_att_school_date
  ON employee_attendance (school_id, attendance_date);
