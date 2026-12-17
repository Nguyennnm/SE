BEGIN;

ALTER TABLE inventory_movements
  ADD COLUMN IF NOT EXISTS quantity_on_hand_before INTEGER CHECK (quantity_on_hand_before IS NULL OR quantity_on_hand_before >= 0),
  ADD COLUMN IF NOT EXISTS quantity_on_hand_after INTEGER CHECK (quantity_on_hand_after IS NULL OR quantity_on_hand_after >= 0),
  ADD COLUMN IF NOT EXISTS quantity_reserved_before INTEGER CHECK (quantity_reserved_before IS NULL OR quantity_reserved_before >= 0),
  ADD COLUMN IF NOT EXISTS quantity_reserved_after INTEGER CHECK (quantity_reserved_after IS NULL OR quantity_reserved_after >= 0);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_type_time
  ON inventory_movements(movement_type, created_at DESC, id DESC);

COMMIT;
