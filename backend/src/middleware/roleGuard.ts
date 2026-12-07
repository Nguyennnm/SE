import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { AppError } from './errorHandler.js';
import { requireAuth } from './authMiddleware.js';

/**
 * RBAC: chỉ cho qua khi người dùng có ÍT NHẤT MỘT trong các quyền được liệt kê.
 * Dùng SAU requireAuth. Ví dụ: router.get('/x', requireAuth, requirePermission('reports:view'), handler)
 */
export function requirePermission(...permissions: string[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new AppError('Vui lòng đăng nhập để tiếp tục.', 401, 'AUTH_REQUIRED'));
    if (!permissions.some(permission => req.auth!.permissions.includes(permission))) {
      return next(new AppError('Bạn không có quyền thực hiện chức năng này.', 403, 'FORBIDDEN'));
    }
    next();
  };
}

/** Kiểm tra theo mã vai trò (customer, sales_staff, warehouse_staff, store_manager, admin). */
export function requireRole(...roles: string[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new AppError('Vui lòng đăng nhập để tiếp tục.', 401, 'AUTH_REQUIRED'));
    if (!roles.includes(req.auth.role)) {
      return next(new AppError('Bạn không có quyền thực hiện chức năng này.', 403, 'FORBIDDEN'));
    }
    next();
  };
}

/**
 * Gộp "đăng nhập + có quyền" thành MỘT middleware.
 * Ví dụ (catalog của Khánh): createApp({ authorizeCatalogAdmin: authorize('catalog:manage') })
 */
export function authorize(...permissions: string[]): RequestHandler {
  const check = requirePermission(...permissions);
  return (req, res, next) => {
    void requireAuth(req, res, error => (error ? next(error) : check(req, res, next)));
  };
}
