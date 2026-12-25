-- Dark mode is the default for the whole site.
-- Existing installs had DB default 'light'; flip the default once and move
-- accounts that still carry the old default to dark. Subsequent runs are no-ops
-- so explicit user choices made after this migration are preserved.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'users'
      AND column_name = 'theme'
      AND column_default LIKE '%light%'
  ) THEN
    ALTER TABLE users ALTER COLUMN theme SET DEFAULT 'dark';
    UPDATE users SET theme = 'dark' WHERE theme = 'light';
  END IF;
END $$;
