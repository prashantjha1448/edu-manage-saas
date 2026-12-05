-- A2 Milestone 3: Daily/weekly class tests and per-student scores
CREATE TABLE class_tests (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  academic_year_id INT NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  class_id INT NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  section_id INT REFERENCES sections(id) ON DELETE RESTRICT,
  subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  teacher_id INT NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
  title VARCHAR(150) NOT NULL CHECK (length(btrim(title)) > 0),
  topic VARCHAR(200),
  test_date DATE NOT NULL,
  max_marks NUMERIC(6,2) NOT NULL CHECK (max_marks > 0),
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_class_tests_class_only
  ON class_tests (school_id, academic_year_id, class_id, subject_id, test_date, lower(btrim(title)))
  WHERE section_id IS NULL;

CREATE UNIQUE INDEX uq_class_tests_section
  ON class_tests (school_id, academic_year_id, class_id, section_id, subject_id, test_date, lower(btrim(title)))
  WHERE section_id IS NOT NULL;

CREATE INDEX idx_class_tests_lookup
  ON class_tests (school_id, academic_year_id, class_id, section_id, test_date DESC);

CREATE TABLE class_test_scores (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  class_test_id BIGINT NOT NULL REFERENCES class_tests(id) ON DELETE RESTRICT,
  enrollment_id INT NOT NULL REFERENCES enrollments(id) ON DELETE RESTRICT,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  marks_obtained NUMERIC(6,2) CHECK (marks_obtained >= 0),
  is_absent BOOLEAN NOT NULL DEFAULT FALSE,
  remarks VARCHAR(255),
  graded_by INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (class_test_id, student_id),
  CHECK (
    (is_absent = TRUE AND marks_obtained IS NULL)
    OR (is_absent = FALSE AND marks_obtained IS NOT NULL)
  )
);

CREATE INDEX idx_class_test_scores_student
  ON class_test_scores (school_id, student_id, class_test_id);
