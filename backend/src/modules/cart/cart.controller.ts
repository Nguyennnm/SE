import type { Request, Response, NextFunction } from 'express';
import { successResponse } from '../../shared/response.js';
import { cartService, type CartOwner } from './cart.service.js';
import { validateCartToken, validateCouponCode, validateQuantity, validateSku } from './cart.validation.js';

// Đã đăng nhập (req.auth do optionalAuth gắn) → dùng giỏ của tài khoản; chưa đăng nhập → giỏ khách theo X-Cart-Token.
function cartOwner(req: Request): CartOwner {
  if (req.auth) return { userId: req.auth.id };
  return { guestToken: validateCartToken(req.header('x-cart-token')) };
}

export class CartController {
  async getCart(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await cartService.getCart(cartOwner(req))));
    } catch (error) { next(error); }
  }

  async addItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const sku = validateSku(req.body?.sku);
      const quantity = validateQuantity(req.body?.quantity);
      res.status(201).json(successResponse(await cartService.addItem(cartOwner(req), sku, quantity)));
    } catch (error) { next(error); }
  }

  async updateQuantity(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const sku = validateSku(req.params.sku);
      const quantity = validateQuantity(req.body?.quantity);
      res.json(successResponse(await cartService.updateQuantity(cartOwner(req), sku, quantity)));
    } catch (error) { next(error); }
  }

  async removeItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await cartService.removeItem(cartOwner(req), validateSku(req.params.sku))));
    } catch (error) { next(error); }
  }

  async clearCart(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await cartService.clearCart(cartOwner(req))));
    } catch (error) { next(error); }
  }

  async applyCoupon(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await cartService.applyCoupon(cartOwner(req), validateCouponCode(req.body?.code))));
    } catch (error) { next(error); }
  }

  async removeCoupon(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await cartService.removeCoupon(cartOwner(req))));
    } catch (error) { next(error); }
  }

  /** POST /api/cart/merge — gộp giỏ khách (X-Cart-Token) vào giỏ tài khoản đang đăng nhập. */
  async mergeGuestCart(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = validateCartToken(req.header('x-cart-token'));
      const merge = await cartService.mergeGuestCart(req.auth!.id, token);
      res.json(successResponse({ merge, cart: await cartService.getCart({ userId: req.auth!.id }) }));
    } catch (error) { next(error); }
  }
}

export const cartController = new CartController();
