import { Router } from 'express';
import { reportingController } from './reporting.controller.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requirePermission } from '../../middleware/roleGuard.js';

// UC48–UC52: /api/reports/... — chỉ Quản lý cửa hàng / Quản trị viên (quyền reports:view).
const router = Router();
router.use(requireAuth, requirePermission('reports:view'));

router.get('/dashboard', (req, res, next) => reportingController.dashboard(req, res, next));
router.get('/sales', (req, res, next) => reportingController.sales(req, res, next));
router.get('/products', (req, res, next) => reportingController.products(req, res, next));
router.get('/inventory', (req, res, next) => reportingController.inventory(req, res, next));
router.get('/order-status', (req, res, next) => reportingController.orderStatus(req, res, next));

export default router;
