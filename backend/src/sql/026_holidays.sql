-- A2 Milestone 8: Academic calendar holidays for attendance & leave calculations
CREATE TABLE holidays (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
  academic_year_id INT NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  title VARCHAR(150) NOT NULL CHECK (length(btrim(title)) > 0),
  holiday_type VARCHAR(25) NOT NULL DEFAULT 'public'
    CHECK (holiday_type IN ('public', 'school', 'vacation', 'restricted')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  description TEXT,
  created_by INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

CREATE UNIQUE INDEX uq_holidays_scope
  ON holidays (school_id, academic_year_id, start_date, end_date, lower(btrim(title)));

CREATE INDEX idx_holidays_school_dates
  ON holidays (school_id, academic_year_id, start_date, end_date);
