CREATE TABLE students(
    id SERIAL PRIMARY KEY,
    school_id INT NOT NULL REFERENCES schools(id),
    user_id INT UNIQUE REFERENCES users(id),
    scholar_number VARCHAR(30) NOT NULL ,
    full_name VARCHAR(100) NOT NULL,
    dob DATE NOT NULL,
    gender VARCHAR(10) NOT NULL CHECK(gender IN('male', 'female', 'other')),
    admission_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'active'CHECK (status IN ('active', 'transferred', 'graduated', 'dropped')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, scholar_number),
  CHECK (admission_date >= dob)
);
