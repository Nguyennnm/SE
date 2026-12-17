import { Router } from 'express';
import { reportingController } from './reporting.controller.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requirePermission } from '../../middleware/roleGuard.js';

// Báo cáo quản trị yêu cầu reports:view; báo cáo tồn kho chấp nhận thêm inventory:read.
const router = Router();
router.use(requireAuth);

router.get('/dashboard', requirePermission('reports:view'), (req, res, next) => reportingController.dashboard(req, res, next));
router.get('/sales', requirePermission('reports:view'), (req, res, next) => reportingController.sales(req, res, next));
router.get('/products', requirePermission('reports:view'), (req, res, next) => reportingController.products(req, res, next));
router.get('/inventory', requirePermission('reports:view', 'inventory:read'), (req, res, next) => reportingController.inventory(req, res, next));
router.get('/order-status', requirePermission('reports:view'), (req, res, next) => reportingController.orderStatus(req, res, next));

export default router;
