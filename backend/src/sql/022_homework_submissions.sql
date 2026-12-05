-- A2 Milestone 4: Homework max_marks extension and single-submission tracking
ALTER TABLE homework
  ADD COLUMN max_marks NUMERIC(6,2) CHECK (max_marks > 0);

CREATE TABLE homework_submissions (
  id BIGSERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  homework_id BIGINT NOT NULL REFERENCES homework(id) ON DELETE RESTRICT,
  enrollment_id INT REFERENCES enrollments(id) ON DELETE RESTRICT,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  submitted_by_user_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  submission_text TEXT,
  attachment_url TEXT,
  attachment_public_id VARCHAR(255),
  status VARCHAR(25) NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'late', 'graded', 'resubmit_requested')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  marks_obtained NUMERIC(6,2) CHECK (marks_obtained >= 0),
  teacher_feedback TEXT,
  graded_by INT REFERENCES users(id) ON DELETE RESTRICT,
  graded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (homework_id, student_id),
  CHECK (
    (submission_text IS NOT NULL AND length(btrim(submission_text)) > 0)
    OR (attachment_url IS NOT NULL AND length(btrim(attachment_url)) > 0)
  ),
  CHECK ((attachment_url IS NULL) = (attachment_public_id IS NULL)),
  CHECK (
    status <> 'graded'
    OR (graded_by IS NOT NULL AND graded_at IS NOT NULL)
  )
);

CREATE INDEX idx_homework_submissions_school_hw
  ON homework_submissions (school_id, homework_id, status);

CREATE INDEX idx_homework_submissions_student
  ON homework_submissions (school_id, student_id, submitted_at DESC);
