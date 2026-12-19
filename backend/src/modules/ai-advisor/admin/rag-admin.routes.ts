import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../../middleware/authMiddleware.js';
import { requirePermission } from '../../../middleware/roleGuard.js';
import { AppError } from '../../../middleware/errorHandler.js';
import { successResponse } from '../../../shared/response.js';
import { enqueueJob, getJob, getStats, importSource, listSources, sourceInput } from './rag-admin.service.js';

const router = Router();
const jobInput = z.strictObject({ sourceId: z.number().int().positive().optional() });
router.use(requireAuth, requirePermission('ai:manage'));
router.get('/stats', async (_req, res) => { res.json(successResponse(await getStats())); });
router.get('/sources', async (_req, res) => { res.json(successResponse(await listSources())); });
router.post('/sources', async (req, res) => {
  const parsed = sourceInput.safeParse(req.body);
  if (!parsed.success) throw new AppError('Tên nguồn, loại nguồn hoặc nội dung tài liệu không hợp lệ.', 400, 'AI_SOURCE_INVALID');
  res.status(201).json(successResponse(await importSource(parsed.data)));
});
for (const kind of ['reindex', 'validate'] as const) {
  router.post('/' + kind, async (req, res) => {
    const parsed = jobInput.safeParse(req.body ?? {});
    if (!parsed.success) throw new AppError('Mã nguồn không hợp lệ.', 400, 'AI_SOURCE_INVALID');
    res.status(202).json(successResponse(await enqueueJob(kind, parsed.data.sourceId, req.auth!.id)));
  });
}
router.get('/jobs/:id', async (req, res) => {
  const parsed = z.uuid().safeParse(req.params.id);
  if (!parsed.success) throw new AppError('Mã tác vụ không hợp lệ.', 400, 'AI_JOB_INVALID');
  res.json(successResponse(await getJob(parsed.data)));
});
export default router;
