import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { env } from '../../../config/env.js';
import { cartService, type CartOwner } from '../../cart/cart.service.js';
import { validateCouponCode, validateQuantity, validateSku } from '../../cart/cart.validation.js';
import type { PendingAction } from './conversation.memory.js';
import type { Intent } from './intent.router.js';
import { getToolArguments } from './tools.registry.js';

export const cartIntents = new Set<Intent['intent']>(['view_cart', 'add_to_cart', 'update_cart', 'remove_from_cart', 'apply_coupon']);

export async function runCartTool(intent: Intent['intent'], raw: string, owner: CartOwner): Promise<{ answer: string; pendingAction: PendingAction | null }> {
  if (!env.AI_AGENT_ENABLED) return { answer: 'Bạn có thể mở giỏ hàng để xem hoặc thay đổi sản phẩm.', pendingAction: null };
  const text = raw.normalize('NFC');
  if (intent === 'view_cart') {
    if (!/^(?:(?:cho tôi |tôi muốn )?xem )?(?:giỏ hàng(?: của tôi)?|trong giỏ có gì)[?.!]*$/iu.test(text)) {
      return { answer: 'Bạn có thể nhắn “Xem giỏ hàng” để xem giỏ hiện tại.', pendingAction: null };
    }
    await getToolArguments('get_cart', { request: text });
    const cart = await cartService.getCart(owner);
    return {
      answer: cart.items.map(item => [item.quantity, '×', item.name, '(' + item.sku + ')'].join(' ')).join('\n')
        || 'Giỏ hàng của bạn đang trống.',
      pendingAction: null,
    };
  }

  const add = /^thêm ([a-z0-9._-]+) (\d+)(?: cái)? vào giỏ(?: hàng)?[.!]?$/iu.exec(text);
  const update = /^(?:sửa|đổi) ([a-z0-9._-]+) thành (\d+)(?: cái)?[.!]?$/iu.exec(text);
  const remove = /^xóa ([a-z0-9._-]+) khỏi giỏ(?: hàng)?[.!]?$/iu.exec(text);
  const coupon = /^(?:áp dụng|dùng) (?:mã (?:giảm giá )?)?([a-z0-9_-]+)(?: cho giỏ(?: hàng)?)?[.!]?$/iu.exec(text);
  const id = randomUUID();
  let pendingAction: PendingAction | null = null;

  // A tool call can propose only a write explicitly stated in the current user turn.
  if (intent === 'apply_coupon' && coupon) {
    const code = validateCouponCode(coupon[1]);
    const args = await getToolArguments('apply_coupon', { code });
    if (args?.code.toUpperCase() === code) pendingAction = { id, type: intent, code };
  } else if (intent === 'remove_from_cart' && remove) {
    const sku = validateSku(remove[1]).toUpperCase();
    const args = await getToolArguments('remove_cart_item', { sku });
    if (args?.sku.toUpperCase() === sku) pendingAction = { id, type: intent, sku };
  } else if ((intent === 'add_to_cart' && add) || (intent === 'update_cart' && update)) {
    const match = add ?? update!;
    const sku = validateSku(match[1]).toUpperCase();
    const quantity = validateQuantity(Number(match[2]));
    const name = intent === 'add_to_cart' ? intent : 'update_cart_quantity';
    const args = quantity <= 10 ? await getToolArguments(name, { sku, quantity }) : null;
    if (args?.sku.toUpperCase() === sku && args.quantity === quantity) pendingAction = { id, type: intent, sku, quantity };
  }

  if (pendingAction) return { answer: 'Bạn xác nhận để mình cập nhật giỏ hàng nhé.', pendingAction };
  const matched = intent === 'apply_coupon' ? coupon : intent === 'add_to_cart' ? add
    : intent === 'update_cart' ? update : remove;
  const quantity = intent === 'add_to_cart' || intent === 'update_cart' ? Number(matched?.[2]) : null;
  if (matched && (quantity === null || quantity <= 10)) {
    return { answer: 'Mình chưa tạo được yêu cầu xác nhận. Bạn có thể thử lại hoặc cập nhật trực tiếp trong giỏ hàng.', pendingAction: null };
  }
  return {
    answer: 'Bạn hãy ghi rõ thao tác, SKU và số lượng từ 1 đến 10, hoặc nhắn “Áp dụng mã TECH500K”.',
    pendingAction: null,
  };
}

export async function executeConfirmedCartAction(owner: CartOwner, action: PendingAction, client: PoolClient) {
  switch (action.type) {
    case 'apply_coupon': {
      const cart = await cartService.applyCoupon(owner, action.code, client);
      return { answer: 'Đã áp dụng mã ' + action.code + '.', cartItemCount: cart.itemCount };
    }
    case 'remove_from_cart': {
      const cart = await cartService.removeItem(owner, action.sku, client);
      return { answer: 'Đã xóa sản phẩm khỏi giỏ hàng.', cartItemCount: cart.itemCount };
    }
    case 'add_to_cart': {
      const cart = await cartService.addItem(owner, action.sku, action.quantity, client);
      return { answer: 'Đã thêm sản phẩm vào giỏ hàng.', cartItemCount: cart.itemCount };
    }
    case 'update_cart': {
      const cart = await cartService.updateQuantity(owner, action.sku, action.quantity, client);
      return { answer: 'Đã cập nhật số lượng trong giỏ hàng.', cartItemCount: cart.itemCount };
    }
  }
}
