BEGIN;

ALTER TABLE inventory_items
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS inventory_alert_settings (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id BIGINT NOT NULL UNIQUE REFERENCES product_variants(id) ON DELETE CASCADE,
  minimum_available INTEGER NOT NULL DEFAULT 5 CHECK (minimum_available >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id BIGINT NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  movement_type VARCHAR(24) NOT NULL
    CHECK (movement_type IN ('opening', 'receipt', 'sale', 'reservation', 'release', 'adjustment', 'count')),
  quantity_on_hand_delta INTEGER NOT NULL DEFAULT 0,
  quantity_reserved_delta INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  reference_code VARCHAR(64),
  changed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_inventory_movement_nonzero
    CHECK (quantity_on_hand_delta <> 0 OR quantity_reserved_delta <> 0)
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_variant_time
  ON inventory_movements(variant_id, created_at DESC, id DESC);

COMMIT;
