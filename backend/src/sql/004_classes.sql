CREATE TABLE classes(
    id SERIAL PRIMARY key ,
    school_id INT NOT NULL REFERENCES schools(id),
    name VARCHAR(50) NOT NULL,
    display_order INT NOT NULL DEFAULT 0 , 
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(school_id, name)
)