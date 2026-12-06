import express, { type Application, type RequestHandler } from 'express';
import cors from 'cors';
import type { Pool } from 'pg';
import productRoutes from './modules/catalog/product.routes.js';
import cartRoutes from './modules/cart/cart.routes.js';
import { productController } from './modules/catalog/product.controller.js';
import { errorHandler } from './middleware/errorHandler.js';
import { isDatabaseConnected, checkDatabaseConnection, pool } from './config/database.js';
import { env } from './config/env.js';
import { catalogAuthorizationPending, createCatalogAdminRouter } from './modules/catalog/catalogAdmin.routes.js';

export function createApp({
  authorizeCatalogAdmin = catalogAuthorizationPending,
  catalogDatabase = pool,
}: {
  authorizeCatalogAdmin?: RequestHandler;
  catalogDatabase?: Pool;
} = {}): Application {
  const app = express();

  // The accounts module supplies the verified session and catalog permission middleware.
  app.use('/api/admin/catalog', cors({ origin: env.CLIENT_URL, credentials: true }),
    createCatalogAdminRouter(catalogDatabase, authorizeCatalogAdmin));

  // Middlewares
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Healthcheck endpoint
  app.get('/api/health', async (_req, res) => {
    await checkDatabaseConnection();
    res.status(200).json({
      status: 'ok',
      service: 'smart-electronics-store-backend',
      version: '1.0.0',
      database: isDatabaseConnected() ? 'connected' : 'disconnected',
      dataSource: isDatabaseConnected() ? 'postgresql' : env.ALLOW_MOCK_DATA ? 'mock' : 'unavailable',
      timestamp: new Date().toISOString(),
    });
  });

  // Catalog Module Routes (UC17: Tìm kiếm sản phẩm, UC16: Xem chi tiết)
  app.use('/api/products', productRoutes);
  app.use('/api/cart', cartRoutes);

  // Direct aliases to facilitate both Frontend and API testing conventions
  app.get('/api/search', (req, res, next) => productController.searchProducts(req, res, next));
  app.get('/api/categories', (req, res, next) => productController.getCategories(req, res, next));
  app.get('/api/brands', (req, res, next) => productController.getBrands(req, res, next));

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Đường dẫn ${req.method} ${req.originalUrl} không tồn tại`,
      },
    });
  });

  // Centralized error handler
  app.use(errorHandler);

  return app;
}

export default createApp();
