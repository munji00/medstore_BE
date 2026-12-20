import { Router } from 'express';
import { requireAdminAuth } from '../../common/middleware/admin-auth.middleware.js';
import { rateLimitMiddleware } from '../../common/middleware/rate-limit.middleware.js';
import { MediaController } from './media.controller.js';

const router = Router();
const controller = new MediaController();

// All media management & presigned URL endpoints require authenticated ADMIN / SUPER_ADMIN
router.use(requireAdminAuth);

// Rate-limited presigned URL generation (max 40 requests per minute per IP)
router.post('/presign', rateLimitMiddleware(40, 60000), controller.presign);
router.post('/verify', rateLimitMiddleware(60, 60000), controller.verify);
router.post('/register', controller.register);
router.get('/resource/:resourceType/:resourceId', controller.getForResource);
router.put('/:resourceType/:resourceId/reorder', controller.reorder);
router.delete('/:assetId', controller.remove);
router.post('/cleanup-orphans', controller.cleanupOrphans);

export default router;
