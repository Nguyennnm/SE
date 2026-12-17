import { Router } from 'express';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { orderController } from './order.controller.js';

const router = Router();
router.post('/checkout', requireAuth, (req, res, next) => orderController.checkout(req, res, next));

export default router;
