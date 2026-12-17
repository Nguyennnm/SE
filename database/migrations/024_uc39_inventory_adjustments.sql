BEGIN;

CREATE TABLE IF NOT EXISTS inventory_adjustment_requests (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id BIGINT NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  requester_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0),
  reason VARCHAR(500) NOT NULL CHECK (btrim(reason) <> ''),
  evidence_basis VARCHAR(500) NOT NULL CHECK (btrim(evidence_basis) <> ''),
  stock_before_request INTEGER NOT NULL CHECK (stock_before_request >= 0),
  reserved_at_request INTEGER NOT NULL CHECK (reserved_at_request >= 0),
  projected_on_hand INTEGER NOT NULL CHECK (projected_on_hand >= 0),
  status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'applied')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  applied_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  applied_at TIMESTAMPTZ,
  applied_on_hand_before INTEGER CHECK (applied_on_hand_before IS NULL OR applied_on_hand_before >= 0),
  applied_on_hand_after INTEGER CHECK (applied_on_hand_after IS NULL OR applied_on_hand_after >= 0)
);

CREATE INDEX IF NOT EXISTS idx_inventory_adjustments_status_time
  ON inventory_adjustment_requests(status, requested_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_adjustments_variant_time
  ON inventory_adjustment_requests(variant_id, requested_at DESC, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_adjustments_one_active_per_variant
  ON inventory_adjustment_requests(variant_id)
  WHERE status IN ('pending', 'approved');

COMMIT;
