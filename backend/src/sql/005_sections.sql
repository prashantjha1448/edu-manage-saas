CREATE TABLE sections (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  class_id INT NOT NULL REFERENCES classes(id),
  name VARCHAR(10) NOT NULL,
  capacity INT CHECK (capacity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (class_id, name)
);