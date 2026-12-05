-- Phase 5: Academics (class_subjects, timetables, exams, marks, homework, school_events)
CREATE TABLE class_subjects (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  academic_year_id INT NOT NULL REFERENCES academic_years(id),
  class_id INT NOT NULL REFERENCES classes(id),
  section_id INT REFERENCES sections(id),
  subject_id INT NOT NULL REFERENCES subjects(id),
  teacher_id INT REFERENCES teachers(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_class_subjects_class_only
  ON class_subjects (academic_year_id, class_id, subject_id)
  WHERE section_id IS NULL;

CREATE UNIQUE INDEX idx_class_subjects_section
  ON class_subjects (academic_year_id, class_id, section_id, subject_id)
  WHERE section_id IS NOT NULL;

CREATE TABLE timetables (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  academic_year_id INT NOT NULL REFERENCES academic_years(id),
  class_id INT NOT NULL REFERENCES classes(id),
  section_id INT NOT NULL REFERENCES sections(id),
  subject_id INT NOT NULL REFERENCES subjects(id),
  teacher_id INT NOT NULL REFERENCES teachers(id),
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  period_number SMALLINT NOT NULL CHECK (period_number BETWEEN 1 AND 12),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time),
  UNIQUE (academic_year_id, section_id, day_of_week, period_number),
  UNIQUE (academic_year_id, teacher_id, day_of_week, period_number)
);

CREATE TABLE exams (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  academic_year_id INT NOT NULL REFERENCES academic_years(id),
  name VARCHAR(100) NOT NULL,
  exam_type VARCHAR(30) NOT NULL
    CHECK (exam_type IN ('unit_test', 'midterm', 'final', 'practical', 'other')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year_id, name),
  CHECK (end_date >= start_date)
);

CREATE TABLE marks (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  exam_id INT NOT NULL REFERENCES exams(id),
  enrollment_id INT NOT NULL REFERENCES enrollments(id),
  student_id INT NOT NULL REFERENCES students(id),
  subject_id INT NOT NULL REFERENCES subjects(id),
  max_marks NUMERIC(6,2) NOT NULL CHECK (max_marks > 0),
  marks_obtained NUMERIC(6,2) CHECK (marks_obtained >= 0 AND marks_obtained <= max_marks),
  is_absent BOOLEAN NOT NULL DEFAULT FALSE,
  remarks VARCHAR(255),
  entered_by INT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (exam_id, enrollment_id, subject_id),
  CHECK (is_absent = TRUE OR marks_obtained IS NOT NULL)
);

CREATE INDEX idx_marks_student_exam
  ON marks (school_id, student_id, exam_id);

CREATE TABLE homework (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  academic_year_id INT NOT NULL REFERENCES academic_years(id),
  class_id INT NOT NULL REFERENCES classes(id),
  section_id INT REFERENCES sections(id),
  subject_id INT NOT NULL REFERENCES subjects(id),
  teacher_id INT NOT NULL REFERENCES teachers(id),
  title VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  attachment_url TEXT,
  due_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_homework_class_due
  ON homework (school_id, class_id, section_id, due_date DESC);

CREATE TABLE school_events (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  academic_year_id INT REFERENCES academic_years(id),
  title VARCHAR(150) NOT NULL,
  event_type VARCHAR(30) NOT NULL
    CHECK (event_type IN ('holiday', 'vacation', 'exam', 'event', 'ptm')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  description TEXT,
  created_by INT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

CREATE INDEX idx_school_events_range
  ON school_events (school_id, start_date, end_date);
