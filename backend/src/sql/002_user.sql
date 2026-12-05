CREATE TABLE users(
    id SERIAL PRIMARY KEY,
    school_id INT NOT NULL REFERENCES schools(id),
    name VARCHAR(100) NOT NULL ,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL,
    CHECK(role IN('admin', 'teacher','student','parent','guard','driver')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
