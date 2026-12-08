BEGIN;

CREATE TABLE IF NOT EXISTS inventory_alerts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id BIGINT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  status VARCHAR(16) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'processed', 'resolved')),
  minimum_available INTEGER NOT NULL CHECK (minimum_available BETWEEN 0 AND 10000),
  available_at_detection INTEGER NOT NULL CHECK (available_at_detection >= 0),
  inventory_updated_at_snapshot TIMESTAMPTZ,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  processed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_alerts_one_active_per_variant
  ON inventory_alerts(variant_id)
  WHERE status IN ('open', 'processed');
CREATE INDEX IF NOT EXISTS idx_inventory_alerts_status_detected
  ON inventory_alerts(status, detected_at DESC, id DESC);

COMMIT;
