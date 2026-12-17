import { Router } from 'express';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requirePermission } from '../../middleware/roleGuard.js';
import { inventoryController } from './inventory.controller.js';

const router = Router();
router.use(requireAuth);
router.get('/movements', requirePermission('inventory:history'), (req, res, next) => inventoryController.searchMovements(req, res, next));
router.get('/:sku/history', requirePermission('inventory:history'), (req, res, next) => inventoryController.movementHistory(req, res, next));
router.get('/movements/:id', requirePermission('inventory:history'), (req, res, next) => inventoryController.movementDetail(req, res, next));

export default router;
