import { Router } from 'express';
import { promotionController } from './promotion.controller.js';

const router = Router();
router.get('/', (req, res, next) => promotionController.list(req, res, next));

export default router;
