-- Multi-tenant white-label school landing page & branding configuration
CREATE TABLE IF NOT EXISTS school_sites (
  school_id INT PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  slug VARCHAR(80) NOT NULL UNIQUE,
  custom_domain VARCHAR(150) UNIQUE,
  tagline VARCHAR(200),
  board VARCHAR(60) NOT NULL DEFAULT 'CBSE',
  city VARCHAR(80) NOT NULL DEFAULT 'Katihar',
  address TEXT,
  logo_url TEXT,
  primary_color VARCHAR(16) NOT NULL DEFAULT '#1d4ed8',
  accent_color VARCHAR(16) NOT NULL DEFAULT '#0f172a',
  hero_heading VARCHAR(200),
  hero_subheading TEXT,
  hero_image_url TEXT,
  promo_video_url TEXT,
  about_heading VARCHAR(160),
  about_text TEXT,
  principal_message TEXT,
  highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  gallery_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_school_sites_slug ON school_sites (LOWER(slug));
CREATE INDEX IF NOT EXISTS idx_school_sites_domain ON school_sites (LOWER(custom_domain))
  WHERE custom_domain IS NOT NULL;
