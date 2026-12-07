import type { Request, Response, NextFunction } from 'express';
import { successResponse } from '../../shared/response.js';
import { customerService } from './customer.service.js';
import { validateCustomer, validateCustomerId, validateCustomerSearch } from './customer.validation.js';

export class CustomerController {
  async search(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { items, pagination } = await customerService.search(validateCustomerSearch(req.query));
      res.json(successResponse(items, undefined, pagination));
    } catch (error) { next(error); }
  }

  async detail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.json(successResponse(await customerService.detail(validateCustomerId(req.params.id)))); } catch (error) { next(error); }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(201).json(successResponse(await customerService.create(req.auth!, validateCustomer(req.body)), 'Đã tạo hồ sơ khách hàng.'));
    } catch (error) { next(error); }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await customerService.update(req.auth!, validateCustomerId(req.params.id), validateCustomer(req.body));
      res.json(successResponse(customer, 'Đã cập nhật hồ sơ khách hàng.'));
    } catch (error) { next(error); }
  }
}

export const customerController = new CustomerController();
