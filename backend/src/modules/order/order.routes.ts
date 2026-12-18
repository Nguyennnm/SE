import { Router } from 'express';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { orderController } from './order.controller.js';

const router = Router();
router.get('/payment/vnpay/ipn', (req, res, next) => orderController.vnpayIpn(req, res, next));
router.post('/payment/vnpay/ipn', (req, res, next) => orderController.vnpayIpn(req, res, next));
router.get('/payment/vnpay/return', (req, res, next) => orderController.vnpayReturn(req, res, next));
router.get('/my', requireAuth, (req, res, next) => orderController.listOrders(req, res, next));
router.post('/:orderCode/cancel', requireAuth, (req, res, next) => orderController.cancelOrder(req, res, next));
router.get('/:orderCode', requireAuth, (req, res, next) => orderController.orderDetail(req, res, next));
router.post('/checkout', requireAuth, (req, res, next) => orderController.checkout(req, res, next));
router.post('/:orderCode/payment/vnpay/start', requireAuth, (req, res, next) => orderController.startVnpayPayment(req, res, next));
router.post('/:orderCode/payment/start', requireAuth, (req, res, next) => orderController.startPayment(req, res, next));
router.post('/payment/result', requireAuth, (req, res, next) => orderController.paymentResult(req, res, next));
router.get('/:orderCode/payment/status', requireAuth, (req, res, next) => orderController.paymentStatus(req, res, next));

export default router;
