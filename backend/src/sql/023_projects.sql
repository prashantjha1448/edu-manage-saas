-- A2 Milestone 5: Individual projects and project submissions (group tables deferred to 024)
CREATE TABLE projects (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  academic_year_id INT NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  class_id INT NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  section_id INT REFERENCES sections(id) ON DELETE RESTRICT,
  subject_id INT REFERENCES subjects(id) ON DELETE RESTRICT,
  teacher_id INT NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
  title VARCHAR(150) NOT NULL CHECK (length(btrim(title)) > 0),
  description TEXT NOT NULL CHECK (length(btrim(description)) > 0),
  assignment_mode VARCHAR(20) NOT NULL DEFAULT 'individual'
    CHECK (assignment_mode IN ('individual', 'group')),
  attachment_url TEXT,
  attachment_public_id VARCHAR(255),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  max_marks NUMERIC(6,2) CHECK (max_marks > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (due_date >= start_date),
  CHECK ((attachment_url IS NULL) = (attachment_public_id IS NULL))
);

CREATE UNIQUE INDEX uq_projects_scope
  ON projects (
    school_id,
    academic_year_id,
    class_id,
    COALESCE(section_id, 0),
    COALESCE(subject_id, 0),
    lower(btrim(title))
  );

CREATE INDEX idx_projects_lookup
  ON projects (school_id, academic_year_id, class_id, section_id, due_date DESC);

CREATE TABLE project_submissions (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  enrollment_id INT REFERENCES enrollments(id) ON DELETE RESTRICT,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  submitted_by_user_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  submission_text TEXT,
  attachment_url TEXT,
  attachment_public_id VARCHAR(255),
  external_url TEXT,
  status VARCHAR(25) NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'late', 'graded', 'resubmit_requested')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  marks_obtained NUMERIC(6,2) CHECK (marks_obtained >= 0),
  teacher_feedback TEXT,
  graded_by INT REFERENCES users(id) ON DELETE RESTRICT,
  graded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, student_id),
  CHECK (
    (submission_text IS NOT NULL AND length(btrim(submission_text)) > 0)
    OR (attachment_url IS NOT NULL AND length(btrim(attachment_url)) > 0)
    OR (external_url IS NOT NULL AND length(btrim(external_url)) > 0)
  ),
  CHECK ((attachment_url IS NULL) = (attachment_public_id IS NULL)),
  CHECK (
    status <> 'graded'
    OR (graded_by IS NOT NULL AND graded_at IS NOT NULL)
  )
);

CREATE INDEX idx_project_submissions_project_status
  ON project_submissions (school_id, project_id, status);

CREATE INDEX idx_project_submissions_student
  ON project_submissions (school_id, student_id, submitted_at DESC);
