import { Router } from 'express';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { orderController } from './order.controller.js';

const router = Router();
router.post('/checkout', requireAuth, (req, res, next) => orderController.checkout(req, res, next));
router.post('/:orderCode/payment/start', requireAuth, (req, res, next) => orderController.startPayment(req, res, next));
router.post('/payment/result', requireAuth, (req, res, next) => orderController.paymentResult(req, res, next));
router.get('/:orderCode/payment/status', requireAuth, (req, res, next) => orderController.paymentStatus(req, res, next));

export default router;
