import { Router } from 'express';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requirePermission } from '../../middleware/roleGuard.js';
import { inventoryController } from './inventory.controller.js';

const router = Router();
router.use(requireAuth);
router.get('/alerts', requirePermission('inventory:alerts:read', 'inventory:alerts:manage'), (req, res, next) => inventoryController.listAlerts(req, res, next));
router.get('/alert-settings', requirePermission('inventory:alerts:read', 'inventory:alerts:manage'), (req, res, next) => inventoryController.listAlertSettings(req, res, next));
router.put('/alert-settings/:sku', requirePermission('inventory:alerts:manage'), (req, res, next) => inventoryController.saveAlertSetting(req, res, next));
router.post('/alerts/:id/process', requirePermission('inventory:alerts:manage'), (req, res, next) => inventoryController.processAlert(req, res, next));
router.get('/adjustments', requirePermission('inventory:adjust:request', 'inventory:adjust:approve', 'inventory:adjust:apply'), (req, res, next) => inventoryController.listAdjustmentRequests(req, res, next));
router.post('/adjustments', requirePermission('inventory:adjust:request'), (req, res, next) => inventoryController.createAdjustmentRequest(req, res, next));
router.post('/adjustments/:id/approve', requirePermission('inventory:adjust:approve'), (req, res, next) => inventoryController.approveAdjustmentRequest(req, res, next));
router.post('/adjustments/:id/apply', requirePermission('inventory:adjust:apply'), (req, res, next) => inventoryController.applyAdjustmentRequest(req, res, next));
router.get('/movements', requirePermission('inventory:history'), (req, res, next) => inventoryController.searchMovements(req, res, next));
router.get('/:sku/history', requirePermission('inventory:history'), (req, res, next) => inventoryController.movementHistory(req, res, next));
router.get('/movements/:id', requirePermission('inventory:history'), (req, res, next) => inventoryController.movementDetail(req, res, next));

export default router;
