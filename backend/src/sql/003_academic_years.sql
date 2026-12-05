CREATE TABLE academic_years(
    id SERIAL PRIMARY KEY,
    school_id INT NOT NULL REFERENCES schools(id),
    name VARCHAR(20) NOT NULL,
    start_date DATE NOT  NULL,
    end_date DATE NOT NULL,
    is_current BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(school_id,name),
    CHECK(end_date > start_date)
);
CREATE UNIQUE INDEX one_current_year_per_school
  ON academic_years (school_id)
  WHERE is_current = TRUE;