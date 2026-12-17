import type { Application } from 'express';
import cors from 'cors';
import { pool } from '../../config/database.js';
import { env } from '../../config/env.js';
import { resolveInventoryIdentity } from '../../middleware/authMiddleware.js';
import { createInventoryRouter } from './inventory.routes.js';

export function mountInventoryAdmin(app: Application): void {
  app.use('/api/inventory', cors({ origin: env.CLIENT_URL, credentials: true }),
    createInventoryRouter(pool, resolveInventoryIdentity));
}
