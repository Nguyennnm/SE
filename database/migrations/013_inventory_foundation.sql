-- Common warehouse schema for UC33, UC36, UC37 and UC39.
-- Existing quantities are retained. A NULL timestamp means the previous update is unknown.
BEGIN;
ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS stock_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS on_hand_version BIGINT NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.inventory_stamp_quantities() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.stock_updated_at := clock_timestamp();
    NEW.on_hand_version := 0;
  ELSE
    NEW.on_hand_version := OLD.on_hand_version +
      CASE WHEN NEW.quantity_on_hand IS DISTINCT FROM OLD.quantity_on_hand THEN 1 ELSE 0 END;
    IF NEW.quantity_on_hand IS DISTINCT FROM OLD.quantity_on_hand
       OR NEW.quantity_reserved IS DISTINCT FROM OLD.quantity_reserved THEN
      NEW.stock_updated_at := clock_timestamp();
    ELSE
      NEW.stock_updated_at := OLD.stock_updated_at;
    END IF;
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS inventory_stamp_quantities ON public.inventory_items;
CREATE TRIGGER inventory_stamp_quantities
  BEFORE INSERT OR UPDATE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.inventory_stamp_quantities();

CREATE TABLE IF NOT EXISTS public.inventory_alert_settings (
  variant_id BIGINT PRIMARY KEY REFERENCES public.product_variants(id) ON DELETE CASCADE,
  minimum_available INTEGER NOT NULL CHECK (minimum_available >= 0),
  configured_by TEXT NOT NULL,
  configured_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  acknowledged_by TEXT,
  acknowledged_at TIMESTAMPTZ,
  CHECK ((acknowledged_by IS NULL) = (acknowledged_at IS NULL))
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id BIGINT NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('receipt', 'issue', 'adjustment', 'reserve', 'release')),
  on_hand_before INTEGER NOT NULL CHECK (on_hand_before >= 0),
  on_hand_after INTEGER NOT NULL CHECK (on_hand_after >= 0),
  reserved_before INTEGER NOT NULL CHECK (reserved_before BETWEEN 0 AND on_hand_before),
  reserved_after INTEGER NOT NULL CHECK (reserved_after BETWEEN 0 AND on_hand_after),
  actor_id TEXT NOT NULL CHECK (btrim(actor_id) <> ''),
  actor_name TEXT NOT NULL CHECK (btrim(actor_name) <> ''),
  source_type TEXT NOT NULL CHECK (btrim(source_type) <> ''),
  source_id TEXT NOT NULL CHECK (btrim(source_id) <> ''),
  reason TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK (on_hand_before <> on_hand_after OR reserved_before <> reserved_after),
  UNIQUE (source_type, source_id, variant_id, movement_type)
);
CREATE INDEX IF NOT EXISTS ix_inventory_movements_time
  ON public.inventory_movements (occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_inventory_movements_variant_time
  ON public.inventory_movements (variant_id, occurred_at DESC, id DESC);

-- Warehouse access goes through the server. The Supabase data API has no
-- anonymous or authenticated policy on these internal tables.
ALTER TABLE public.inventory_alert_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
COMMIT;
