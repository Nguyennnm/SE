import type { Application } from 'express';
import cors from 'cors';
import { pool } from '../../config/database.js';
import { env } from '../../config/env.js';
import { authorize } from '../../middleware/roleGuard.js';
import { createCatalogAdminRouter } from './catalogAdmin.routes.js';

export function mountCatalogAdmin(app: Application): void {
  app.use('/api/admin/catalog', cors({ origin: env.CLIENT_URL, credentials: true }),
    createCatalogAdminRouter(pool, authorize('catalog:manage')));
}
