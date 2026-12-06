-- UC10: assign stable codes to imported brands without changing their IDs.
BEGIN;
ALTER TABLE public.brands
  ADD COLUMN IF NOT EXISTS code VARCHAR(30),
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
UPDATE public.brands SET code = 'brand-' || id WHERE code IS NULL;
ALTER TABLE public.brands ALTER COLUMN code SET NOT NULL;
-- Catalog imports from earlier milestones supply only the brand name.
ALTER TABLE public.brands ALTER COLUMN code
  SET DEFAULT ('brand-' || left(replace(gen_random_uuid()::text, '-', ''), 24));
CREATE UNIQUE INDEX IF NOT EXISTS ux_brands_admin_code ON public.brands (code);
CREATE UNIQUE INDEX IF NOT EXISTS ux_brands_admin_name ON public.brands (lower(btrim(name)));
COMMIT;
