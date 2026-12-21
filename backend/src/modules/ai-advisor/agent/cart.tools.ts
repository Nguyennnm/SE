import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { env } from '../../../config/env.js';
import { cartService, type CartOwner } from '../../cart/cart.service.js';
import { validateCouponCode, validateQuantity, validateSku } from '../../cart/cart.validation.js';
import { structuredSearch } from '../retrieval/structured.retriever.js';
import type { PendingAction } from './conversation.memory.js';
import { quotesCurrentMessage, resolveProductReference, type ConversationProduct } from './conversation-products.js';
import type { Intent } from './intent.router.js';
import { getToolArguments } from './tools.registry.js';

const writeTools = {
  add_to_cart: 'add_to_cart',
  update_cart: 'update_cart_quantity',
  remove_from_cart: 'remove_cart_item',
  apply_coupon: 'apply_coupon',
} as const;

export const cartIntents = new Set<Intent['intent']>(['view_cart', 'add_to_cart', 'update_cart', 'remove_from_cart', 'apply_coupon']);

interface CartContext {
  lastShownSkus: readonly string[];
  recentProducts: readonly ConversationProduct[];
  selectedSku: string | null;
}

function cartReply(answer: string, pendingAction: PendingAction | null = null) {
  return { answer, pendingAction };
}

export async function runCartTool(intent: Intent['intent'], message: string, owner: CartOwner, context: CartContext) {
  if (!env.AI_AGENT_ENABLED) return cartReply('Bạn có thể mở giỏ hàng để xem hoặc thay đổi sản phẩm.');
  const cart = await cartService.getCart(owner);
  if (intent === 'view_cart') {
    return cartReply(cart.items.map(item => '- ' + [item.quantity, '×', item.name, '(' + item.sku + ')'].join(' ')).join('\n')
      || 'Giỏ hàng của bạn đang trống.');
  }

  if (!(intent in writeTools)) return cartReply('Bạn muốn thực hiện thao tác nào với giỏ hàng?');
  const tool = writeTools[intent as keyof typeof writeTools];
  const args = await getToolArguments(tool, {
    message,
    lastShown: context.lastShownSkus.map((sku, index) => ({
      ...context.recentProducts.find(product => product.sku === sku), sku, position: index + 1,
    })),
    recentProducts: context.recentProducts,
    selectedSku: context.selectedSku,
    cart: cart.items.map(({ sku, name, quantity }, index) => ({ position: index + 1, sku, name, quantity })),
  });
  if (!args?.request || !quotesCurrentMessage(message, args.request)) {
    return cartReply('Mình chưa xác định được yêu cầu thay đổi giỏ. Bạn muốn mình thêm, xóa, đổi số lượng hay áp mã nào?');
  }
  const id = randomUUID();
  if ('code' in args) {
    if (!args.code || !message.toUpperCase().includes(args.code.toUpperCase()) || !quotesCurrentMessage(message, args.code)) {
      return cartReply('Bạn muốn dùng mã giảm giá nào?');
    }
    if (!cart.items.length) return cartReply('Giỏ hàng của bạn đang trống.');
    return cartReply('Bạn xác nhận áp dụng mã này nhé.', { id, type: 'apply_coupon', code: validateCouponCode(args.code) });
  }

  if (!args.target) return cartReply('Bạn muốn thao tác với mẫu nào trong danh sách hoặc trong giỏ?');
  const sku = await resolveProductReference(args.target, message, { ...context, cartItems: cart.items });
  if (!sku) return cartReply('Mình chưa xác định được phiên bản. Bạn có thể nói rõ tên, số thứ tự hoặc SKU của mẫu đó.');
  const cartItem = cart.items.find(item => item.sku.toUpperCase() === sku.toUpperCase());
  if (intent === 'remove_from_cart') {
    if (!cartItem) return cartReply('Phiên bản này chưa có trong giỏ hàng của bạn.');
    return cartReply('Bạn xác nhận xóa mẫu này khỏi giỏ nhé.', {
      id, type: intent, sku: cartItem.sku, productName: cartItem.name,
    });
  }
  if (intent !== 'add_to_cart' && intent !== 'update_cart') return cartReply('Mình chưa xác định được thao tác cần thực hiện.');
  if (intent === 'update_cart' && !cartItem) return cartReply('Phiên bản này chưa có trong giỏ hàng của bạn.');
  if (!('quantity' in args) || args.quantity == null) return cartReply('Bạn muốn số lượng bao nhiêu?');
  const quantity = validateQuantity(args.quantity);
  if (quantity > 10) return cartReply('Mỗi thao tác qua trợ lý hỗ trợ số lượng từ 1 đến 10.');

  const { variants: [variant] } = await structuredSearch({ inStock: false, skus: [validateSku(sku).toUpperCase()] });
  if (!variant || variant.selling_price_vnd == null) return cartReply('Phiên bản này hiện chưa thể mua ở cửa hàng.');
  const total = intent === 'add_to_cart' ? (cartItem?.quantity ?? 0) + quantity : quantity;
  if (total > variant.available_stock) {
    return cartReply(variant.available_stock
      ? 'Mẫu này chỉ còn ' + variant.available_stock + ' sản phẩm có thể mua.'
      : 'Phiên bản này hiện đã hết hàng.');
  }
  return cartReply('Bạn xác nhận để mình cập nhật giỏ hàng nhé.', {
    id, type: intent, sku: variant.sku, quantity, productName: variant.variant_name || variant.model_name,
  });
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
