-- Add per-user theme preference (light | dark), defaulting to dark
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS theme TEXT NOT NULL DEFAULT 'dark'
  CHECK (theme IN ('light', 'dark'));
