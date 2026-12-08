import type { PoolClient } from 'pg';
import { isDatabaseConnected, pool } from '../../config/database.js';
import { AppError } from '../../middleware/errorHandler.js';

interface PromotionRow {
  id: number;
  code: string;
  title: string;
  description: string;
  starts_at: Date;
  ends_at: Date;
  minimum_subtotal_vnd: number;
  discount_type: 'fixed' | 'percent';
  discount_value: number;
  max_discount_vnd: number | null;
  usage_limit: number | null;
  usage_count: number;
  per_user_limit: number | null;
  is_active: boolean;
}

export interface ValidatedPromotion {
  id: number;
  code: string;
  discount: number;
}

const promotionSelect = `SELECT id, code, title, description, starts_at, ends_at,
  minimum_subtotal_vnd, discount_type, discount_value, max_discount_vnd,
  usage_limit, usage_count, per_user_limit, is_active
  FROM promotions`;

export function calculatePromotionDiscount(
  promotion: Pick<PromotionRow, 'discount_type' | 'discount_value' | 'max_discount_vnd'>,
  subtotal: number,
): number {
  const rawDiscount = promotion.discount_type === 'fixed'
    ? Number(promotion.discount_value)
    : Math.floor(subtotal * Number(promotion.discount_value) / 100);
  return Math.min(
    subtotal,
    promotion.max_discount_vnd == null ? rawDiscount : Math.min(rawDiscount, Number(promotion.max_discount_vnd))
  );
}

export class PromotionService {
  async listActive() {
    if (!isDatabaseConnected()) {
      throw new AppError('Chưa kết nối được database. Vui lòng thử lại sau.', 503, 'DATABASE_UNAVAILABLE');
    }
    const result = await pool.query<PromotionRow>(
      `${promotionSelect}
       WHERE is_active AND starts_at <= NOW() AND ends_at > NOW()
         AND (usage_limit IS NULL OR usage_count < usage_limit)
       ORDER BY ends_at ASC, id ASC`
    );
    return result.rows.map(row => ({
      code: row.code,
      title: row.title,
      description: row.description,
      startsAt: new Date(row.starts_at).toISOString(),
      endsAt: new Date(row.ends_at).toISOString(),
      minimumSubtotal: Number(row.minimum_subtotal_vnd),
      discountType: row.discount_type,
      discountValue: Number(row.discount_value),
      maxDiscount: row.max_discount_vnd == null ? null : Number(row.max_discount_vnd),
      remainingUses: row.usage_limit == null ? null : Math.max(0, Number(row.usage_limit) - Number(row.usage_count)),
      perUserLimit: row.per_user_limit == null ? null : Number(row.per_user_limit),
    }));
  }

  async validate(
    client: PoolClient,
    code: string,
    subtotal: number,
    userId?: number,
    lock = false,
  ): Promise<ValidatedPromotion> {
    const result = await client.query<PromotionRow>(
      `${promotionSelect} WHERE upper(code) = upper($1)${lock ? ' FOR UPDATE' : ''}`,
      [code]
    );
    const promotion = result.rows[0];
    if (!promotion) throw new AppError('Mã giảm giá không tồn tại.', 400, 'INVALID_COUPON');
    if (!promotion.is_active || promotion.starts_at.getTime() > Date.now()) {
      throw new AppError('Chương trình khuyến mãi chưa bắt đầu hoặc đã bị tạm dừng.', 409, 'PROMOTION_NOT_ACTIVE');
    }
    if (promotion.ends_at.getTime() <= Date.now()) {
      throw new AppError('Mã giảm giá đã hết hạn.', 409, 'PROMOTION_EXPIRED');
    }
    if (promotion.usage_limit != null && Number(promotion.usage_count) >= Number(promotion.usage_limit)) {
      throw new AppError('Mã giảm giá đã hết lượt sử dụng.', 409, 'PROMOTION_USAGE_LIMIT_REACHED');
    }
    if (subtotal < Number(promotion.minimum_subtotal_vnd)) {
      throw new AppError(
        `Đơn hàng cần đạt tối thiểu ${new Intl.NumberFormat('vi-VN').format(Number(promotion.minimum_subtotal_vnd))}₫ để áp dụng mã này.`,
        409,
        'PROMOTION_MINIMUM_NOT_MET'
      );
    }
    if (userId != null && promotion.per_user_limit != null) {
      const redemption = await client.query<{ uses: number }>(
        `SELECT COUNT(*)::int AS uses
         FROM promotion_redemptions
         WHERE promotion_id = $1 AND user_id = $2`,
        [promotion.id, userId]
      );
      if (Number(redemption.rows[0].uses) >= Number(promotion.per_user_limit)) {
        throw new AppError('Bạn đã sử dụng hết số lượt của mã giảm giá này.', 409, 'PROMOTION_USER_LIMIT_REACHED');
      }
    }

    const discount = calculatePromotionDiscount(promotion, subtotal);
    return { id: Number(promotion.id), code: promotion.code, discount };
  }
}

export const promotionService = new PromotionService();
