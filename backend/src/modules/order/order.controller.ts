import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/response.js';
import { orderService } from './order.service.js';
import { validateCheckoutInput } from './order.validation.js';
import { validatePaymentResult } from './order.validation.js';
import { validateCancellationReason } from './order.validation.js';
import { env } from '../../config/env.js';

export class OrderController {
  async listOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await orderService.listOrders(req.auth!);
      res.status(200).json(successResponse(result));
    } catch (error) { next(error); }
  }

  async orderDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orderCode = typeof req.params.orderCode === 'string' ? req.params.orderCode : '';
      const result = await orderService.orderDetail(req.auth!, orderCode);
      res.status(200).json(successResponse(result));
    } catch (error) { next(error); }
  }

  async cancelOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orderCode = typeof req.params.orderCode === 'string' ? req.params.orderCode : '';
      const result = await orderService.cancelOrder(req.auth!, orderCode, validateCancellationReason(req.body));
      res.status(200).json(successResponse(result));
    } catch (error) { next(error); }
  }

  async checkout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await orderService.checkout(req.auth!, validateCheckoutInput(req.body));
      res.status(result.repeated ? 200 : 201).json(successResponse(result));
    } catch (error) {
      next(error);
    }
  }

  async startPayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orderCode = typeof req.params.orderCode === 'string' ? req.params.orderCode : '';
      const result = await orderService.startPayment(req.auth!, orderCode);
      res.status(200).json(successResponse(result));
    } catch (error) { next(error); }
  }

  async startVnpayPayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orderCode = typeof req.params.orderCode === 'string' ? req.params.orderCode : '';
      const result = await orderService.startVnpayPayment(req.auth!, orderCode, req.ip || '127.0.0.1');
      res.status(200).json(successResponse(result));
    } catch (error) { next(error); }
  }

  async vnpayIpn(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json(await orderService.processVnpayIpn(req.method === 'POST' ? req.body : req.query));
    } catch (error) { next(error); }
  }

  async vnpayReturn(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { orderCode } = await orderService.verifyVnpayReturn(req.query);
      const clientUrl = env.CLIENT_URL.replace(/\/+$/, '');
      res.redirect(303, `${clientUrl}/#/don-hang/${encodeURIComponent(orderCode)}`);
    } catch (error) { next(error); }
  }

  async paymentResult(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await orderService.recordPaymentResult(req.auth!, validatePaymentResult(req.body));
      res.status(200).json(successResponse(result));
    } catch (error) { next(error); }
  }

  async paymentStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orderCode = typeof req.params.orderCode === 'string' ? req.params.orderCode : '';
      const result = await orderService.paymentStatus(req.auth!, orderCode);
      res.status(200).json(successResponse(result));
    } catch (error) { next(error); }
  }
}

export const orderController = new OrderController();
