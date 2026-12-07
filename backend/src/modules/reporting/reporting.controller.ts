import type { Request, Response, NextFunction } from 'express';
import { successResponse } from '../../shared/response.js';
import { reportingService } from './reporting.service.js';
import {
  validateGroupBy, validateInventoryFilters, validateOrderStatusFilters, validatePeriod, validateProductFilters,
} from './reporting.validation.js';

export class ReportingController {
  async dashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.json(successResponse(await reportingService.dashboard(validatePeriod(req.query)))); } catch (error) { next(error); }
  }

  async sales(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json(successResponse(await reportingService.sales(validatePeriod(req.query), validateGroupBy(req.query.groupBy))));
    } catch (error) { next(error); }
  }

  async products(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.json(successResponse(await reportingService.products(validateProductFilters(req.query)))); } catch (error) { next(error); }
  }

  async inventory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.json(successResponse(await reportingService.inventory(validateInventoryFilters(req.query)))); } catch (error) { next(error); }
  }

  async orderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.json(successResponse(await reportingService.orderStatus(validateOrderStatusFilters(req.query)))); } catch (error) { next(error); }
  }
}

export const reportingController = new ReportingController();
