import { Router, json, type ErrorRequestHandler, type Request, type RequestHandler, type Response } from 'express';
import type { Pool } from 'pg';
import { AppError } from '../../middleware/errorHandler.js';
import { successResponse } from '../../shared/response.js';
import { stockFeature } from './inventory.stock.js';
import { historyFeature } from './inventory.history.js';
import { alertsFeature } from './inventory.alerts.js';
import { adjustmentsFeature } from './inventory.adjustments.js';

export const inventoryPermissions = [
  'inventory:read', 'inventory:history', 'inventory:alerts:read', 'inventory:alerts:manage',
  'inventory:adjust:request', 'inventory:adjust:approve', 'inventory:adjust:apply',
] as const;
export type InventoryPermission = typeof inventoryPermissions[number];
export interface InventoryIdentity { id: string; name: string; permissions: readonly string[] }
export type ResolveInventoryIdentity = (req: Request) => Promise<InventoryIdentity | null> | InventoryIdentity | null;

export type InventoryFeature = (router: Router, db: Pool) => void;
export function inventoryActor(res: Response): InventoryIdentity {
  return res.locals.inventoryActor as InventoryIdentity;
}

export function requireInventory(...permissions: InventoryPermission[]): RequestHandler {
  return (_req, res, next) => {
    const granted = inventoryActor(res).permissions;
    if (!permissions.some(permission => granted.includes(permission))) {
      return next(new AppError('Bạn chưa có quyền thực hiện thao tác kho này.', 403, 'INVENTORY_FORBIDDEN'));
    }
    next();
  };
}

const inventoryError: ErrorRequestHandler = (error, _req, _res, next) => {
  if (error instanceof AppError) return next(error);
  if (error.code === '42P01' || error.code === '42703') {
    return next(new AppError('Database chưa có migration quản lý kho.', 503, 'INVENTORY_SCHEMA_PENDING'));
  }
  if (['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', '28P01', '57P01'].includes(error.code)
    || (typeof error.code === 'string' && error.code.startsWith('08'))) {
    return next(new AppError('Không kết nối được database kho.', 503, 'INVENTORY_DATABASE_UNAVAILABLE'));
  }
  if (error.status === 400 || error.status === 413) {
    return next(new AppError('Dữ liệu gửi lên sai định dạng hoặc vượt giới hạn.', error.status, 'INVALID_INVENTORY_INPUT'));
  }
  console.error('[Inventory]', error.code ?? error.name);
  return next(new AppError('Không hoàn tất được thao tác kho. Vui lòng thử lại.', 500, 'INVENTORY_OPERATION_FAILED'));
};

export function createInventoryRouter(db: Pool, resolveIdentity?: ResolveInventoryIdentity) {
  const router = Router();
  router.use(async (req, res, next) => {
    if (!resolveIdentity) throw new AppError('Quyền truy cập kho chưa được kết nối.', 503, 'INVENTORY_AUTH_PENDING');
    const actor = await resolveIdentity(req);
    if (!actor || !actor.id.trim() || !actor.name.trim()) {
      if (req.get('authorization')) {
        throw new AppError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 401, 'AUTH_SESSION_EXPIRED');
      }
      throw new AppError('Vui lòng đăng nhập để truy cập kho.', 401, 'AUTH_REQUIRED');
    }
    res.locals.inventoryActor = actor;
    next();
  });
  router.use(requireInventory(...inventoryPermissions), json({ limit: '32kb' }));
  router.get('/access', (_req, res) => {
    res.json(successResponse({ permissions: inventoryPermissions.filter(permission => inventoryActor(res).permissions.includes(permission)) }));
  });
  for (const register of [...stockFeature, ...historyFeature, ...alertsFeature, ...adjustmentsFeature]) register(router, db);
  router.use(inventoryError);
  return router;
}
