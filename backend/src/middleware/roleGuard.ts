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

/** Gộp sẵn "đăng nhập + có quyền" thành một mảng middleware. Ví dụ: router.use(...authorize('catalog:manage')) */
export const authorize = (...permissions: string[]): RequestHandler[] => [requireAuth, requirePermission(...permissions)];
