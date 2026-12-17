BEGIN;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS full_name VARCHAR(150),
  ADD COLUMN IF NOT EXISTS phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS shipping_address TEXT,
  ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20),
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS coupon_code VARCHAR(40),
  ADD COLUMN IF NOT EXISTS subtotal_vnd NUMERIC(14,0) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_vnd NUMERIC(14,0) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_vnd NUMERIC(14,0) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS request_key VARCHAR(128),
  ADD COLUMN IF NOT EXISTS request_hash VARCHAR(64);

CREATE TABLE IF NOT EXISTS order_requests (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_key VARCHAR(128) NOT NULL,
  request_hash VARCHAR(64),
  status VARCHAR(20) NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'completed', 'failed')),
  order_id BIGINT REFERENCES orders(id) ON DELETE SET NULL,
  error_code VARCHAR(64),
  confirmed_items JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_order_requests_user_key UNIQUE (user_id, request_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_user_request_key
  ON orders(user_id, request_key)
  WHERE user_id IS NOT NULL AND request_key IS NOT NULL;

COMMIT;
