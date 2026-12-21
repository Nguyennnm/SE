import type { PoolClient } from 'pg';
import { pool, isDatabaseConnected } from '../../config/database.js';
import { AppError } from '../../middleware/errorHandler.js';
import { promotionService } from '../promotions/promotion.service.js';

export interface CartItem {
  id: number;
  sku: string;
  productId: string;
  name: string;
  brand: string;
  category: string;
  categoryCode: string;
  ramGb: number | null;
  storageGb: number | null;
  color: string | null;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number | null;
  observedUnitPrice: number | null;
  availableStock: number;
  isAvailable: boolean;
  priceChanged: boolean;
}

export interface Cart {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  couponCode: string | null;
  couponError: string | null;
  discount: number;
  total: number;
}

interface CartItemRow {
  id: number;
  sku: string;
  product_id: number;
  model_name: string;
  variant_name: string;
  brand: string;
  category: string;
  category_code: string;
  ram_gb: number | null;
  storage_gb: number | null;
  color: string | null;
  image_url: string | null;
  quantity: number;
  unit_price: number | null;
  observed_unit_price: number | null;
  available_stock: number;
  product_active: boolean;
  variant_active: boolean;
}

interface VariantRow {
  id: number;
  product_active: boolean;
  variant_active: boolean;
  unit_price: number | null;
}

interface SellableVariantRow extends VariantRow {
  available_stock: number;
}

function requireDatabase(): void {
  if (!isDatabaseConnected()) {
    throw new AppError('Giỏ hàng cần kết nối PostgreSQL. Vui lòng thử lại sau.', 503, 'DATABASE_UNAVAILABLE');
  }
}

/** Chủ giỏ: khách vãng lai (guest token trong header X-Cart-Token) hoặc tài khoản đã đăng nhập. */
export type CartOwner = { userId: number } | { guestToken: string };

const emptyCart = (): Cart => ({ items: [], itemCount: 0, subtotal: 0, couponCode: null, couponError: null, discount: 0, total: 0 });

async function getOrCreateCartId(client: PoolClient, owner: CartOwner): Promise<number> {
  const result = 'userId' in owner
    ? await client.query<{ id: number }>(
      `INSERT INTO shopping_carts (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
       RETURNING id`,
      [owner.userId]
    )
    : await client.query<{ id: number }>(
      `INSERT INTO shopping_carts (guest_token)
       VALUES ($1)
       ON CONFLICT (guest_token) DO UPDATE SET updated_at = NOW()
       RETURNING id`,
      [owner.guestToken]
    );
  return result.rows[0].id;
}

async function findCartId(client: PoolClient, owner: CartOwner, lock = true): Promise<number | undefined> {
  const where = 'userId' in owner ? 'user_id = $1' : 'guest_token = $1';
  const value = 'userId' in owner ? owner.userId : owner.guestToken;
  const result = await client.query<{ id: number }>(
    `SELECT id FROM shopping_carts WHERE ${where}${lock ? ' FOR UPDATE' : ''}`,
    [value]
  );
  return result.rows[0]?.id;
}

function toCart(rows: CartItemRow[], couponCode: string | null, discount = 0, couponError: string | null = null): Cart {
  const items = rows.map((row): CartItem => {
    const unitPrice = row.product_active && row.variant_active && row.unit_price != null && row.unit_price > 0
      ? Number(row.unit_price) : null;
    return {
      id: Number(row.id),
      sku: row.sku,
      productId: String(row.product_id),
      // Tên biến thể (vd. "iPhone 16 128GB") để khách phân biệt các phiên bản cùng mẫu trong giỏ (UC19)
      name: row.variant_name || row.model_name,
      brand: row.brand,
      category: row.category,
      categoryCode: row.category_code,
      ramGb: row.ram_gb == null ? null : Number(row.ram_gb),
      storageGb: row.storage_gb == null ? null : Number(row.storage_gb),
      color: row.color,
      imageUrl: row.image_url,
      quantity: Number(row.quantity),
      unitPrice,
      observedUnitPrice: row.observed_unit_price == null ? null : Number(row.observed_unit_price),
      availableStock: Number(row.available_stock),
      isAvailable: unitPrice != null && Number(row.available_stock) >= Number(row.quantity),
      priceChanged: row.observed_unit_price == null
        ? unitPrice != null
        : unitPrice !== Number(row.observed_unit_price),
    };
  });
  const subtotal = items.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0);
  return {
    items,
    itemCount: items.reduce((count, item) => count + item.quantity, 0),
    subtotal,
    couponCode,
    couponError,
    discount,
    total: Math.max(0, subtotal - discount),
  };
}

const CART_ITEMS_SQL = `
  SELECT ci.id, v.sku, p.id AS product_id, p.model_name, v.variant_name,
    b.name AS brand, c.name AS category, c.code AS category_code,
    v.ram_gb, v.storage_gb, v.specifications->>'color' AS color,
    (SELECT img.image_url FROM product_images img
      WHERE img.product_id = p.id AND (img.variant_id = v.id OR img.variant_id IS NULL)
      ORDER BY (img.variant_id = v.id) DESC NULLS LAST, img.is_primary DESC,
        img.display_order, img.id LIMIT 1) AS image_url,
    ci.quantity, v.selling_price_vnd AS unit_price, ci.observed_unit_price_vnd AS observed_unit_price,
    GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0) AS available_stock,
    p.is_active AS product_active, v.is_active AS variant_active
  FROM cart_items ci
  JOIN product_variants v ON v.id = ci.variant_id
  JOIN products p ON p.id = v.product_id
  JOIN brands b ON b.id = p.brand_id
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN inventory_items i ON i.variant_id = v.id
  WHERE ci.cart_id = $1
  ORDER BY ci.created_at, ci.id`;

async function readCart(client: PoolClient, cartId: number, owner: CartOwner): Promise<Cart> {
  const [cart, result] = await Promise.all([
    client.query<{ coupon_code: string | null }>('SELECT coupon_code FROM shopping_carts WHERE id = $1', [cartId]),
    client.query<CartItemRow>(CART_ITEMS_SQL, [cartId]),
  ]);
  const couponCode = cart.rows[0]?.coupon_code ?? null;
  if (!couponCode) return toCart(result.rows, null);
  const itemPrices = result.rows.reduce((sum, row) => {
    const price = row.product_active && row.variant_active && row.unit_price != null && row.unit_price > 0
      ? Number(row.unit_price) : 0;
    return sum + price * Number(row.quantity);
  }, 0);
  try {
    const userId = 'userId' in owner ? owner.userId : undefined;
    const promotion = await promotionService.validate(client, couponCode, itemPrices, userId);
    return toCart(result.rows, couponCode, promotion.discount);
  } catch (error) {
    if (error instanceof AppError && (error.code === 'INVALID_COUPON' || error.code.startsWith('PROMOTION_'))) {
      return toCart(result.rows, couponCode, 0, error.message);
    }
    throw error;
  }
}

async function clearIneligibleCoupon(client: PoolClient, cartId: number): Promise<void> {
  await client.query(
    `UPDATE shopping_carts c SET coupon_code = NULL
     WHERE c.id = $1 AND c.coupon_code IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM promotions promo
         WHERE promo.code = c.coupon_code
           AND (SELECT COALESCE(SUM(v.selling_price_vnd * ci.quantity), 0)
                FROM cart_items ci
                JOIN product_variants v ON v.id = ci.variant_id
                JOIN products p ON p.id = v.product_id
                WHERE ci.cart_id = c.id AND p.is_active AND v.is_active
                  AND v.selling_price_vnd IS NOT NULL) >= promo.minimum_subtotal_vnd
       )`,
    [cartId]
  );
}

async function lockSellableVariant(client: PoolClient, sku: string): Promise<SellableVariantRow> {
  const result = await client.query<VariantRow>(
    `SELECT v.id, p.is_active AS product_active, v.is_active AS variant_active,
      v.selling_price_vnd AS unit_price
     FROM product_variants v
     JOIN products p ON p.id = v.product_id
     WHERE v.sku = $1
     FOR UPDATE OF v`,
    [sku]
  );
  const variant = result.rows[0];
  if (!variant) throw new AppError('Không tìm thấy SKU.', 404, 'CART_VARIANT_NOT_FOUND');
  if (!variant.product_active || !variant.variant_active) {
    throw new AppError('Sản phẩm đã ngừng kinh doanh.', 409, 'CART_PRODUCT_UNAVAILABLE');
  }
  if (variant.unit_price == null || variant.unit_price <= 0) {
    throw new AppError('SKU chưa có giá bán nên không thể thêm vào giỏ.', 409, 'CART_PRICE_UNAVAILABLE');
  }
  const inventory = await client.query<{ available_stock: number }>(
    `SELECT GREATEST(quantity_on_hand - quantity_reserved, 0) AS available_stock
     FROM inventory_items WHERE variant_id = $1 FOR UPDATE`,
    [variant.id]
  );
  const sellable = { ...variant, available_stock: Number(inventory.rows[0]?.available_stock ?? 0) };
  if (sellable.available_stock < 1) {
    throw new AppError('SKU hiện đã hết hàng.', 409, 'CART_OUT_OF_STOCK');
  }
  return sellable;
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>, transaction?: PoolClient): Promise<T> {
  if (transaction) return work(transaction);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export interface CartMergeResult {
  mergedSkus: string[];
  adjustedSkus: string[];
  skippedSkus: string[];
}

export class CartService {
  async getCart(owner: CartOwner): Promise<Cart> {
    requireDatabase();
    const client = await pool.connect();
    try {
      const cartId = await findCartId(client, owner, false);
      return cartId ? await readCart(client, cartId, owner) : emptyCart();
    } finally {
      client.release();
    }
  }

  async addItem(owner: CartOwner, sku: string, quantity: number, transaction?: PoolClient): Promise<Cart> {
    requireDatabase();
    return inTransaction(async client => {
      const cartId = await getOrCreateCartId(client, owner);
      const variant = await lockSellableVariant(client, sku);
      const existing = await client.query<{ quantity: number }>(
        'SELECT quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2 FOR UPDATE',
        [cartId, variant.id]
      );
      const nextQuantity = Number(existing.rows[0]?.quantity ?? 0) + quantity;
      if (nextQuantity > variant.available_stock) {
        throw new AppError(`Chỉ còn ${variant.available_stock} sản phẩm có thể mua.`, 409, 'CART_INSUFFICIENT_STOCK');
      }
      await client.query(
        `INSERT INTO cart_items (cart_id, variant_id, quantity, observed_unit_price_vnd)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (cart_id, variant_id) DO UPDATE SET
           quantity = EXCLUDED.quantity,
           observed_unit_price_vnd = EXCLUDED.observed_unit_price_vnd,
           updated_at = NOW()`,
        [cartId, variant.id, nextQuantity, variant.unit_price]
      );
      await clearIneligibleCoupon(client, cartId);
      await client.query('UPDATE shopping_carts SET updated_at = NOW() WHERE id = $1', [cartId]);
      return readCart(client, cartId, owner);
    }, transaction);
  }

  async updateQuantity(owner: CartOwner, sku: string, quantity: number, transaction?: PoolClient): Promise<Cart> {
    requireDatabase();
    return inTransaction(async client => {
      const cartId = await findCartId(client, owner);
      if (!cartId) throw new AppError('Không tìm thấy giỏ hàng.', 404, 'CART_NOT_FOUND');
      const variant = await lockSellableVariant(client, sku);
      if (quantity > variant.available_stock) {
        throw new AppError(`Chỉ còn ${variant.available_stock} sản phẩm có thể mua.`, 409, 'CART_INSUFFICIENT_STOCK');
      }
      const result = await client.query(
        `UPDATE cart_items SET quantity = $3, observed_unit_price_vnd = $4, updated_at = NOW()
         WHERE cart_id = $1 AND variant_id = $2`,
        [cartId, variant.id, quantity, variant.unit_price]
      );
      if (!result.rowCount) throw new AppError('Không tìm thấy sản phẩm trong giỏ.', 404, 'CART_ITEM_NOT_FOUND');
      await clearIneligibleCoupon(client, cartId);
      await client.query('UPDATE shopping_carts SET updated_at = NOW() WHERE id = $1', [cartId]);
      return readCart(client, cartId, owner);
    }, transaction);
  }

  async removeItem(owner: CartOwner, sku: string, transaction?: PoolClient): Promise<Cart> {
    requireDatabase();
    return inTransaction(async client => {
      const cartId = await findCartId(client, owner);
      if (!cartId) return emptyCart();
      await client.query(
        `DELETE FROM cart_items ci USING product_variants v
         WHERE ci.cart_id = $1 AND ci.variant_id = v.id AND v.sku = $2`,
        [cartId, sku]
      );
      await clearIneligibleCoupon(client, cartId);
      await client.query('UPDATE shopping_carts SET updated_at = NOW() WHERE id = $1', [cartId]);
      return readCart(client, cartId, owner);
    }, transaction);
  }

  async clearCart(owner: CartOwner): Promise<Cart> {
    requireDatabase();
    return inTransaction(async client => {
      const cartId = await findCartId(client, owner);
      if (!cartId) return emptyCart();
      await client.query('DELETE FROM cart_items WHERE cart_id = $1', [cartId]);
      await client.query('UPDATE shopping_carts SET coupon_code = NULL WHERE id = $1', [cartId]);
      await client.query('UPDATE shopping_carts SET updated_at = NOW() WHERE id = $1', [cartId]);
      return emptyCart();
    });
  }

  async applyCoupon(owner: CartOwner, code: string, transaction?: PoolClient): Promise<Cart> {
    requireDatabase();
    return inTransaction(async client => {
      const cartId = await findCartId(client, owner);
      if (!cartId) throw new AppError('Giỏ hàng đang trống.', 409, 'COUPON_CART_EMPTY');
      const cart = await readCart(client, cartId, owner);
      if (!cart.items.length) throw new AppError('Giỏ hàng đang trống.', 409, 'COUPON_CART_EMPTY');
      const userId = 'userId' in owner ? owner.userId : undefined;
      await promotionService.validate(client, code, cart.subtotal, userId);
      await client.query(
        'UPDATE shopping_carts SET coupon_code = $2, updated_at = NOW() WHERE id = $1',
        [cartId, code]
      );
      return readCart(client, cartId, owner);
    }, transaction);
  }

  async removeCoupon(owner: CartOwner): Promise<Cart> {
    requireDatabase();
    return inTransaction(async client => {
      const cartId = await findCartId(client, owner);
      if (!cartId) return emptyCart();
      await client.query(
        'UPDATE shopping_carts SET coupon_code = NULL, updated_at = NOW() WHERE id = $1',
        [cartId]
      );
      return readCart(client, cartId, owner);
    });
  }

  /**
   * UC19 + UC02: khi khách đăng nhập, gộp giỏ khách (guest token) vào giỏ của tài khoản.
   * Cộng dồn số lượng cùng SKU nhưng không vượt tồn khả dụng; bỏ qua SKU ngừng bán/hết hàng.
   * Sau khi gộp, giỏ khách được làm trống để không gộp lại lần nữa.
   */
  async mergeGuestCart(userId: number, guestToken: string): Promise<CartMergeResult> {
    requireDatabase();
    return inTransaction(async client => {
      const result: CartMergeResult = { mergedSkus: [], adjustedSkus: [], skippedSkus: [] };
      const guestCartId = await findCartId(client, { guestToken });
      if (!guestCartId) return result;
      const guestItems = await client.query<{ variant_id: number; sku: string; quantity: number; coupon_code: string | null }>(
        `SELECT ci.variant_id, v.sku, ci.quantity, c.coupon_code
         FROM cart_items ci
         JOIN product_variants v ON v.id = ci.variant_id
         JOIN shopping_carts c ON c.id = ci.cart_id
         WHERE ci.cart_id = $1 ORDER BY ci.created_at, ci.id`,
        [guestCartId]
      );
      if (!guestItems.rows.length) return result;
      const userCartId = await getOrCreateCartId(client, { userId });
      for (const item of guestItems.rows) {
        let variant: SellableVariantRow;
        try {
          variant = await lockSellableVariant(client, item.sku);
        } catch (error) {
          if (error instanceof AppError) { result.skippedSkus.push(item.sku); continue; }
          throw error;
        }
        const existing = await client.query<{ quantity: number }>(
          'SELECT quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2 FOR UPDATE',
          [userCartId, variant.id]
        );
        const wanted = Number(existing.rows[0]?.quantity ?? 0) + Number(item.quantity);
        const nextQuantity = Math.min(wanted, variant.available_stock);
        if (nextQuantity < wanted) result.adjustedSkus.push(item.sku);
        await client.query(
          `INSERT INTO cart_items (cart_id, variant_id, quantity, observed_unit_price_vnd)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (cart_id, variant_id) DO UPDATE SET
             quantity = EXCLUDED.quantity,
             observed_unit_price_vnd = EXCLUDED.observed_unit_price_vnd,
             updated_at = NOW()`,
          [userCartId, variant.id, nextQuantity, variant.unit_price]
        );
        result.mergedSkus.push(item.sku);
      }
      const guestCoupon = guestItems.rows[0].coupon_code;
      if (guestCoupon) {
        await client.query(
          'UPDATE shopping_carts SET coupon_code = COALESCE(coupon_code, $2) WHERE id = $1',
          [userCartId, guestCoupon]
        );
      }
      await clearIneligibleCoupon(client, userCartId);
      await client.query('DELETE FROM cart_items WHERE cart_id = $1', [guestCartId]);
      await client.query('UPDATE shopping_carts SET coupon_code = NULL, updated_at = NOW() WHERE id = $1', [guestCartId]);
      await client.query('UPDATE shopping_carts SET updated_at = NOW() WHERE id = $1', [userCartId]);
      return result;
    });
  }
}

export const cartService = new CartService();
