-- Feature 3: Explicit class-level policy for independent student login (FALSE for Nursery-4, TRUE for 5-12)
ALTER TABLE classes
  ADD COLUMN allow_student_login BOOLEAN NOT NULL DEFAULT FALSE;

-- Feature 2: Standalone index for Scholar ID login lookup (before school_id is known)
CREATE INDEX idx_students_scholar_number
  ON students (scholar_number);

-- Phase 2 Core + Feature 3: Academic session enrollment & promotion history
CREATE TABLE enrollments (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  student_id INT NOT NULL REFERENCES students(id),
  academic_year_id INT NOT NULL REFERENCES academic_years(id),
  class_id INT NOT NULL REFERENCES classes(id),
  section_id INT REFERENCES sections(id),
  roll_number INT CHECK (roll_number > 0),
  status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'promoted', 'repeated', 'transferred', 'dropped')),
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, academic_year_id)
);

-- Prevent duplicate roll numbers in the same section & academic year
CREATE UNIQUE INDEX idx_enrollments_unique_roll
  ON enrollments (section_id, academic_year_id, roll_number)
  WHERE section_id IS NOT NULL AND roll_number IS NOT NULL;

-- Fast class/section roster & attendance list queries
CREATE INDEX idx_enrollments_roster
  ON enrollments (school_id, academic_year_id, class_id, section_id);
