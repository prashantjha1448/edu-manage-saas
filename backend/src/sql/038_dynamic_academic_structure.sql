-- Phase 1: Dynamic School Classes & Sections Configuration
-- Safely extends academic_years, classes, and sections without breaking existing data or session-agnostic callers.

-- 1. Academic Years audit columns
ALTER TABLE academic_years
  ADD COLUMN IF NOT EXISTS created_by INT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE academic_years
  ADD COLUMN IF NOT EXISTS updated_by INT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE academic_years
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 2. Dynamic Classes: optional academic session link, active flag, audit timestamps
ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS academic_year_id INT REFERENCES academic_years(id) ON DELETE SET NULL;

ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS created_by INT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS updated_by INT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS classes_school_year_lower_name_uidx
  ON classes (school_id, COALESCE(academic_year_id, 0), LOWER(name));

CREATE INDEX IF NOT EXISTS idx_classes_school_active_order
  ON classes (school_id, is_active, display_order, id);

-- 3. Dynamic Sections: custom names up to 50 chars, display order, active flag, audit timestamps
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sections'
      AND column_name = 'name'
      AND COALESCE(character_maximum_length, 0) < 50
  ) THEN
    ALTER TABLE sections ALTER COLUMN name TYPE VARCHAR(50);
  END IF;
END $$;

ALTER TABLE sections
  ADD COLUMN IF NOT EXISTS display_order INT;

WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY class_id ORDER BY name ASC, id ASC) AS rn
  FROM sections
)
UPDATE sections s
SET display_order = r.rn
FROM ranked r
WHERE s.id = r.id
  AND s.display_order IS NULL;

ALTER TABLE sections
  ALTER COLUMN display_order SET DEFAULT 1;

ALTER TABLE sections
  ALTER COLUMN display_order SET NOT NULL;

ALTER TABLE sections
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE sections
  ADD COLUMN IF NOT EXISTS created_by INT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE sections
  ADD COLUMN IF NOT EXISTS updated_by INT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE sections
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS sections_class_lower_name_uidx
  ON sections (class_id, LOWER(name));

CREATE INDEX IF NOT EXISTS idx_sections_school_class_active_order
  ON sections (school_id, class_id, is_active, display_order, id);
