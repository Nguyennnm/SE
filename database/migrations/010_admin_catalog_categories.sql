-- UC09: existing categories remain active and keep their identifiers.
BEGIN;
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
CREATE UNIQUE INDEX IF NOT EXISTS ux_categories_admin_name
  ON public.categories (lower(btrim(name)));
COMMIT;
