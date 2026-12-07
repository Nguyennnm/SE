import type { Request, Response, NextFunction } from 'express';
import { successResponse } from '../../shared/response.js';
import { usersService } from './users.service.js';
import {
  validateActive, validateRole, validateRoleCode, validateStaff, validateUserFilters, validateUserId,
} from './users.validation.js';

export class UsersController {
  async listPermissions(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.json(successResponse(await usersService.listPermissions())); } catch (error) { next(error); }
  }

  async listRoles(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.json(successResponse(await usersService.listRoles())); } catch (error) { next(error); }
  }

  async createRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(201).json(successResponse(await usersService.createRole(req.auth!, validateRole(req.body)), 'Đã tạo vai trò.'));
    } catch (error) { next(error); }
  }

  async updateRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const code = validateRoleCode(req.params.code, 'code');
      res.json(successResponse(await usersService.updateRole(req.auth!, code, validateRole(req.body)), 'Đã lưu cấu hình quyền.'));
    } catch (error) { next(error); }
  }

  async deleteRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await usersService.deleteRole(req.auth!, validateRoleCode(req.params.code, 'code'));
      res.json(successResponse(null, 'Đã xóa vai trò.'));
    } catch (error) { next(error); }
  }

  async listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { items, pagination } = await usersService.listUsers(validateUserFilters(req.query));
      res.json(successResponse(items, undefined, pagination));
    } catch (error) { next(error); }
  }

  async createStaff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await usersService.createStaff(req.auth!, validateStaff(req.body));
      res.status(201).json(successResponse(result, 'Đã cấp tài khoản. Nhân viên dùng mã thiết lập để đặt mật khẩu.'));
    } catch (error) { next(error); }
  }

  async assignRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await usersService.assignRole(req.auth!, validateUserId(req.params.id), validateRoleCode(req.body?.roleCode));
      res.json(successResponse(user, 'Đã gán vai trò.'));
    } catch (error) { next(error); }
  }

  async setStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const active = validateActive(req.body?.isActive);
      const user = await usersService.setActive(req.auth!, validateUserId(req.params.id), active);
      res.json(successResponse(user, active ? 'Đã mở khóa tài khoản.' : 'Đã khóa tài khoản và thu hồi phiên đăng nhập.'));
    } catch (error) { next(error); }
  }
}

export const usersController = new UsersController();
