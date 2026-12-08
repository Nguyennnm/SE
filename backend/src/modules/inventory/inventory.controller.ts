import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../middleware/errorHandler.js';
import { successResponse } from '../../shared/response.js';
import { inventoryService } from './inventory.service.js';
import { validateInventoryMovementFilters, validateInventoryMovementId } from './inventory.validation.js';
import { inventoryAlertsService } from './inventory-alerts.service.js';
import {
  validateAlertSku, validateInventoryAlertFilters, validateInventoryAlertId, validateMinimumAvailable,
} from './inventory-alerts.validation.js';
import { inventoryAdjustmentsService } from './inventory-adjustments.service.js';
import {
  validateInventoryAdjustmentFilters, validateInventoryAdjustmentId, validateInventoryAdjustmentInput,
} from './inventory-adjustments.validation.js';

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
  async listAdjustmentRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.auth;
      if (!user) throw new AppError('Vui lòng đăng nhập để tiếp tục.', 401, 'AUTH_REQUIRED');
      res.json(successResponse(await inventoryAdjustmentsService.listRequests(
        validateInventoryAdjustmentFilters(req.query),
        user.id,
        user.permissions.includes('inventory:adjust:approve')
      )));
    } catch (error) {
      next(error);
    }
  }

  async createAdjustmentRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.auth;
      if (!user) throw new AppError('Vui lòng đăng nhập để tiếp tục.', 401, 'AUTH_REQUIRED');
      res.status(201).json(successResponse(await inventoryAdjustmentsService.createRequest(
        user.id, validateInventoryAdjustmentInput(req.body)
      )));
    } catch (error) {
      next(error);
    }
  }

  async approveAdjustmentRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.auth;
      if (!user) throw new AppError('Vui lòng đăng nhập để tiếp tục.', 401, 'AUTH_REQUIRED');
      res.json(successResponse(await inventoryAdjustmentsService.approveRequest(
        validateInventoryAdjustmentId(req.params.id), user.id
      )));
    } catch (error) {
      next(error);
    }
  }

  async applyAdjustmentRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.auth;
      if (!user) throw new AppError('Vui lòng đăng nhập để tiếp tục.', 401, 'AUTH_REQUIRED');
      res.json(successResponse(await inventoryAdjustmentsService.applyRequest(
        validateInventoryAdjustmentId(req.params.id), user.id
      )));
    } catch (error) {
      next(error);
    }
  }

  async listAlerts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await inventoryAlertsService.listAlerts(validateInventoryAlertFilters(req.query))));
    } catch (error) {
      next(error);
    }
  }

  async listAlertSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await inventoryAlertsService.listSettings(validateInventoryAlertFilters(req.query))));
    } catch (error) {
      next(error);
    }
  }

  async saveAlertSetting(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.auth;
      if (!user) throw new AppError('Vui lòng đăng nhập để tiếp tục.', 401, 'AUTH_REQUIRED');
      const result = await inventoryAlertsService.saveSetting(
        validateAlertSku(req.params.sku), validateMinimumAvailable(req.body?.minimumAvailable), user.id
      );
      res.json(successResponse(result));
    } catch (error) {
      next(error);
    }
  }

  async processAlert(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.auth;
      if (!user) throw new AppError('Vui lòng đăng nhập để tiếp tục.', 401, 'AUTH_REQUIRED');
      res.json(successResponse(await inventoryAlertsService.processAlert(
        validateInventoryAlertId(req.params.id), user.id
      )));
    } catch (error) {
      next(error);
    }
  }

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
