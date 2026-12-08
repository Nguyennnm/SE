import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/response.js';
import { orderService } from './order.service.js';
import { validateCheckoutInput } from './order.validation.js';

export class OrderController {
  async checkout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await orderService.checkout(req.auth!, validateCheckoutInput(req.body));
      res.status(result.repeated ? 200 : 201).json(successResponse(result));
    } catch (error) {
      next(error);
    }
  }
}

export const orderController = new OrderController();
