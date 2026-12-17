-- Every recovery closes the acknowledged episode so a later shortage can surface again.
BEGIN;
CREATE OR REPLACE FUNCTION public.inventory_rearm_alert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public.inventory_alert_settings SET acknowledged_at = NULL, acknowledged_by = NULL
      WHERE variant_id = OLD.variant_id AND acknowledged_at IS NOT NULL;
    RETURN OLD;
  END IF;
  UPDATE public.inventory_alert_settings SET acknowledged_at = NULL, acknowledged_by = NULL
    WHERE variant_id = NEW.variant_id AND acknowledged_at IS NOT NULL
      AND NEW.quantity_on_hand - NEW.quantity_reserved >= minimum_available;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS inventory_rearm_alert ON public.inventory_items;
CREATE TRIGGER inventory_rearm_alert
  AFTER INSERT OR UPDATE OF quantity_on_hand, quantity_reserved OR DELETE ON public.inventory_items
  FOR EACH ROW EXECUTE FUNCTION public.inventory_rearm_alert();
COMMIT;
