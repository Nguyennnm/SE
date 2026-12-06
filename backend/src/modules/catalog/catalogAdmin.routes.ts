import { Router, json, type ErrorRequestHandler, type RequestHandler } from 'express';
import type { Pool } from 'pg';
import { AppError } from '../../middleware/errorHandler.js';
import { successResponse } from '../../shared/response.js';
import { taxonomyStore } from './catalogAdmin.service.js';
import { catalogChanges, catalogFilters, catalogId } from './catalogAdmin.validation.js';
import { categoryAdmin } from './catalogAdmin.category.js';
import { brandAdmin } from './catalogAdmin.brand.js';
import { productAdmin } from './catalogAdmin.product.js';

export const catalogAuthorizationPending: RequestHandler = (_req, _res, next) => {
  next(new AppError('Quyền quản trị catalog chưa được kết nối.', 503, 'CATALOG_AUTH_PENDING'));
};

const catalogError: ErrorRequestHandler = (error, _req, _res, next) => {
  if (error instanceof AppError) return next(error);
  if (error.code === '23505') {
    const name = ['brands_name_key', 'ux_brands_admin_name', 'ux_categories_admin_name'].includes(error.constraint);
    return next(new AppError(name ? 'Tên này đã được sử dụng.' : 'Mã này đã được sử dụng.', 409,
      name ? 'DUPLICATE_NAME' : 'DUPLICATE_CODE'));
  }
  if (error.code === '42P01' || error.code === '42703') {
    return next(new AppError('Database chưa có migration quản trị catalog.', 503, 'CATALOG_SCHEMA_PENDING'));
  }
  if (error.code === 'ECONNREFUSED' || error.code === '28P01' || error.code === 'ETIMEDOUT'
    || (typeof error.code === 'string' && error.code.startsWith('08')) || error.code === '57P01') {
    return next(new AppError('Không kết nối được database catalog.', 503, 'CATALOG_DATABASE_UNAVAILABLE'));
  }
  if (error.status === 400 || error.status === 413) {
    return next(new AppError('Dữ liệu gửi lên sai định dạng hoặc vượt giới hạn.', error.status, 'INVALID_BODY'));
  }
  console.error('[Catalog admin]', error.code ?? error.name);
  return next(new AppError('Không hoàn tất được thao tác catalog.', 500, 'CATALOG_OPERATION_FAILED'));
};

export type CatalogRegistration = (router: Router, db: Pool) => void;

export function registerTaxonomy(resource: 'categories' | 'brands', limits: { code: number; name: number }): CatalogRegistration {
  return (router, db) => {
    const service = taxonomyStore(db, resource);
    const path = `/${resource}`;
    const single = `${path}/:id`;
    router.get(path, async (req, res) => {
      const { items, pagination } = await service.list(catalogFilters(req.query));
      res.json(successResponse(items, undefined, pagination));
    });
    router.get(single, async (req, res) => {
      res.json(successResponse(await service.get(catalogId(req.params.id, 'id', true))));
    });
    router.post(path, async (req, res) => {
      const created = await service.create(catalogChanges(req.body, true, limits).changes);
      res.status(201).json(successResponse(created, 'Đã tạo bản ghi.'));
    });
    router.patch(single, async (req, res) => {
      const updated = await service.update(catalogId(req.params.id, 'id', true),
        catalogChanges(req.body, false, limits).changes);
      res.json(successResponse(updated, 'Đã cập nhật bản ghi.'));
    });
  };
}

export function createCatalogAdminRouter(db: Pool, authorize: RequestHandler) {
  const router = Router();
  router.use(authorize, json({ limit: '128kb' }));
  for (const register of [...categoryAdmin, ...brandAdmin, ...productAdmin]) register(router, db);
  router.use(catalogError);
  return router;
}
