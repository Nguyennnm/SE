import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/response.js';
import { promotionService } from './promotion.service.js';

export class PromotionController {
  async list(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await promotionService.listActive()));
    } catch (error) {
      next(error);
    }
  }
}

export const promotionController = new PromotionController();
