import { Router } from 'express';
import { customerController } from './customer.controller.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requirePermission } from '../../middleware/roleGuard.js';

// UC44 (tạo/cập nhật) và UC45 (tìm kiếm/xem) hồ sơ khách hàng: /api/customers
// Quyền tra cứu (customers:read) KHÔNG đủ để tạo/sửa (customers:write) — NFR04.
const router = Router();
router.use(requireAuth);

router.get('/', requirePermission('customers:read'), (req, res, next) => customerController.search(req, res, next));
router.get('/:id', requirePermission('customers:read'), (req, res, next) => customerController.detail(req, res, next));
router.post('/', requirePermission('customers:write'), (req, res, next) => customerController.create(req, res, next));
router.put('/:id', requirePermission('customers:write'), (req, res, next) => customerController.update(req, res, next));

export default router;
