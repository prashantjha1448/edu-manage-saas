-- A2 Milestone 9: User device push tokens for Firebase Cloud Messaging (FCM)
CREATE TABLE user_device_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  platform VARCHAR(15) NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  device_id VARCHAR(120) NOT NULL CHECK (length(btrim(device_id)) > 0),
  fcm_token TEXT NOT NULL CHECK (length(btrim(fcm_token)) > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (fcm_token),
  UNIQUE (user_id, device_id)
);

CREATE INDEX idx_user_device_tokens_active
  ON user_device_tokens (user_id)
  WHERE is_active = TRUE;
