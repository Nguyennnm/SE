BEGIN;

CREATE TABLE IF NOT EXISTS promotions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  title VARCHAR(150) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  minimum_subtotal_vnd NUMERIC(14,0) NOT NULL DEFAULT 0 CHECK (minimum_subtotal_vnd >= 0),
  discount_type VARCHAR(12) NOT NULL CHECK (discount_type IN ('fixed', 'percent')),
  discount_value NUMERIC(14,2) NOT NULL CHECK (discount_value > 0),
  max_discount_vnd NUMERIC(14,0) CHECK (max_discount_vnd IS NULL OR max_discount_vnd > 0),
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  per_user_limit INTEGER CHECK (per_user_limit IS NULL OR per_user_limit > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_promotions_window CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS promotion_redemptions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  promotion_id BIGINT NOT NULL REFERENCES promotions(id) ON DELETE RESTRICT,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  order_id BIGINT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  discount_vnd NUMERIC(14,0) NOT NULL CHECK (discount_vnd > 0),
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_promotion_redemption_per_order UNIQUE (promotion_id, user_id, order_id)
);

CREATE INDEX IF NOT EXISTS idx_promotion_redemptions_user
  ON promotion_redemptions(promotion_id, user_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS idx_promotions_active_window
  ON promotions(starts_at, ends_at) WHERE is_active;

INSERT INTO promotions (
  code, title, description, is_active, starts_at, ends_at,
  minimum_subtotal_vnd, discount_type, discount_value, usage_limit, per_user_limit
)
VALUES (
  'TECH500K', 'Giảm 500.000₫', 'Giảm 500.000₫ cho đơn hàng từ 5.000.000₫.',
  TRUE, NOW() - INTERVAL '1 day', TIMESTAMPTZ '2027-12-31 23:59:59+07',
  5000000, 'fixed', 500000, 1000, 1
)
ON CONFLICT (code) DO NOTHING;

COMMIT;
