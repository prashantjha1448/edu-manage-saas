CREATE TABLE subjects (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  name VARCHAR(100) NOT NULL,
  code VARCHAR(20),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name),
  UNIQUE (school_id, code)
);