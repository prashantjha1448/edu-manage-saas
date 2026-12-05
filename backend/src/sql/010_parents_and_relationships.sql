-- Global parent profile (1 row per parent across all schools)
CREATE TABLE parents (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL UNIQUE REFERENCES users(id),
  occupation VARCHAR(100),
  address TEXT,
  emergency_phone VARCHAR(20),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Many-to-many link: 1 parent <-> multiple children (even across schools), 1 child <-> father/mother/guardian
CREATE TABLE parent_student_relationships (
  id SERIAL PRIMARY KEY,
  parent_id INT NOT NULL REFERENCES parents(id),
  student_id INT NOT NULL REFERENCES students(id),
  relationship VARCHAR(20) NOT NULL
    CHECK (relationship IN ('father', 'mother', 'guardian')),
  is_primary_contact BOOLEAN NOT NULL DEFAULT FALSE,
  can_pickup BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (parent_id, student_id)
);

-- Fast lookup: given a student, find their parents (for notifications / WhatsApp receipts)
CREATE INDEX idx_parent_student_student_id
  ON parent_student_relationships (student_id);

-- At most one primary contact per student
CREATE UNIQUE INDEX idx_one_primary_parent_per_student
  ON parent_student_relationships (student_id)
  WHERE is_primary_contact = TRUE;
