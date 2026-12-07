import { Router } from 'express';
import { authController } from './auth.controller.js';
import { requireAuth } from '../../middleware/authMiddleware.js';

// UC01–UC06: /api/auth/...
const router = Router();

router.post('/register', (req, res, next) => authController.register(req, res, next));
router.post('/login', (req, res, next) => authController.login(req, res, next));
router.post('/forgot-password', (req, res, next) => authController.forgotPassword(req, res, next));
router.post('/reset-password', (req, res, next) => authController.resetPassword(req, res, next));

router.post('/logout', requireAuth, (req, res, next) => authController.logout(req, res, next));
router.get('/me', requireAuth, (req, res, next) => authController.me(req, res, next));
router.patch('/me', requireAuth, (req, res, next) => authController.updateProfile(req, res, next));
router.post('/change-password', requireAuth, (req, res, next) => authController.changePassword(req, res, next));

export default router;
