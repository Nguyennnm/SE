-- UC39: verified counts and the approval/application audit for each request.
CREATE TABLE IF NOT EXISTS public.inventory_adjustment_requests (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  variant_id BIGINT NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  request_key UUID NOT NULL,
  expected_on_hand INTEGER NOT NULL CHECK (expected_on_hand >= 0),
  expected_on_hand_version BIGINT NOT NULL CHECK (expected_on_hand_version >= 0),
  reserved_at_request INTEGER NOT NULL CHECK (reserved_at_request BETWEEN 0 AND expected_on_hand),
  counted_on_hand INTEGER NOT NULL CHECK (counted_on_hand >= reserved_at_request AND counted_on_hand <> expected_on_hand),
  reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
  source_reference TEXT CHECK (length(source_reference) <= 160),
  requested_by TEXT NOT NULL,
  requester_name TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  approved_by TEXT,
  approver_name TEXT,
  approved_at TIMESTAMPTZ,
  applied_by TEXT,
  applier_name TEXT,
  applied_at TIMESTAMPTZ,
  status TEXT GENERATED ALWAYS AS (
    CASE WHEN applied_at IS NOT NULL THEN 'applied'
         WHEN approved_at IS NOT NULL THEN 'approved' ELSE 'pending' END
  ) STORED,
  CHECK ((approved_at IS NULL AND approved_by IS NULL AND approver_name IS NULL)
      OR (approved_at IS NOT NULL AND approved_by IS NOT NULL AND approver_name IS NOT NULL)),
  CHECK ((applied_at IS NULL AND applied_by IS NULL AND applier_name IS NULL)
      OR (applied_at IS NOT NULL AND applied_by IS NOT NULL AND applier_name IS NOT NULL AND approved_at IS NOT NULL)),
  UNIQUE (requested_by, request_key)
);
CREATE INDEX IF NOT EXISTS ix_inventory_adjustments_status
  ON public.inventory_adjustment_requests (status, requested_at DESC, id DESC);
ALTER TABLE public.inventory_adjustment_requests ENABLE ROW LEVEL SECURITY;
