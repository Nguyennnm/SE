import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../middleware/errorHandler.js';
import { successResponse } from '../../shared/response.js';
import { inventoryService } from './inventory.service.js';
import { validateInventoryMovementFilters, validateInventoryMovementId } from './inventory.validation.js';

function validateSku(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 180) {
    throw new AppError('SKU không hợp lệ.', 400, 'INVALID_SKU');
  }
  return value.trim();
}

function validatePagination(query: Request['query']) {
  const parse = (value: unknown, fallback: number) =>
    value === undefined ? fallback : typeof value === 'string' ? Number(value) : Number.NaN;
  const page = parse(query.page, 1);
  const pageSize = parse(query.pageSize, 20);
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100
    || !Number.isSafeInteger(offset) || offset > 2_147_483_647) {
    throw new AppError('Thông tin phân trang không hợp lệ.', 400, 'INVALID_PAGINATION');
  }
  return { page, pageSize };
}

export class InventoryController {
  async searchMovements(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await inventoryService.searchMovements(validateInventoryMovementFilters(req.query))));
    } catch (error) {
      next(error);
    }
  }

  async movementDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await inventoryService.movementDetail(validateInventoryMovementId(req.params.id))));
    } catch (error) {
      next(error);
    }
  }

  async movementHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const sku = validateSku(req.params.sku);
      res.json(successResponse(await inventoryService.movementHistory(sku, validatePagination(req.query))));
    } catch (error) {
      next(error);
    }
  }
}

export const inventoryController = new InventoryController();
