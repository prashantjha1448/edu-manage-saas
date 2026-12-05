-- Teaching staff profiles (school-scoped, linked to global users)
CREATE TABLE teachers (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  user_id INT NOT NULL REFERENCES users(id),
  employee_code VARCHAR(30) NOT NULL,
  qualification VARCHAR(100),
  specialization VARCHAR(100),
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'on_leave', 'resigned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, user_id),
  UNIQUE (school_id, employee_code)
);

-- Lookup index for Feature 2 (login by Employee ID before school_id is known)
CREATE INDEX idx_teachers_employee_code
  ON teachers (employee_code);

-- Non-teaching staff profiles (guard, driver, clerk, peon, etc.)
CREATE TABLE staff (
  id SERIAL PRIMARY KEY,
  school_id INT NOT NULL REFERENCES schools(id),
  user_id INT REFERENCES users(id),
  full_name VARCHAR(100) NOT NULL,
  staff_type VARCHAR(20) NOT NULL
    CHECK (staff_type IN ('guard', 'driver', 'clerk', 'peon', 'other')),
  employee_code VARCHAR(30) NOT NULL,
  phone VARCHAR(20),
  license_number VARCHAR(50),
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'on_leave', 'resigned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, user_id),
  UNIQUE (school_id, employee_code)
);

-- Lookup index for Feature 2 (guard/driver login by Employee ID)
CREATE INDEX idx_staff_employee_code
  ON staff (employee_code);
