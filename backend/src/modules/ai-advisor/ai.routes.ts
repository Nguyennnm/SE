import { Router, type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { AppError } from '../../middleware/errorHandler.js';
import { aiController } from './ai.controller.js';
import ragAdminRoutes from './admin/rag-admin.routes.js';

const router = Router();
router.use('/admin', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, ragAdminRoutes);
const chatLimit = rateLimit({
  windowMs: 60_000,
  limit: Math.max(1, env.AI_RATE_LIMIT_PER_MINUTE || 10),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new AppError('Bạn đã gửi quá nhiều tin nhắn. Hãy thử lại sau một phút.', 429, 'AI_RATE_LIMIT')),
});

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!env.AI_ENABLED) return next(new AppError('Trợ lý AI chưa được bật.', 503, 'AI_DISABLED'));
  return req.header('authorization') !== undefined ? requireAuth(req, res, next) : next();
});

router.post('/chat', chatLimit, aiController.chat);
router.post('/compare', chatLimit, aiController.compare);
router.get('/conversations/:id', aiController.history);
router.post('/chat/actions', aiController.act);

const migrationError: ErrorRequestHandler = (error, _req, _res, next) => {
  if (error.code === '42P01') {
    return next(new AppError('Database chưa có đủ migration cho trợ lý AI.', 503, 'AI_DATABASE_NOT_READY'));
  }
  return next(error);
};
router.use(migrationError);

export default router;
