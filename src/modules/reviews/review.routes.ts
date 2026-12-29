import { Router } from 'express';
import { ReviewController } from './review.controller.js';
import { optionalAuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { rateLimitMiddleware } from '../../common/middleware/rate-limit.middleware.js';

const router = Router();
const controller = new ReviewController();

router.get('/product/:productId', controller.getByProduct);
router.post('/media/presign', rateLimitMiddleware(20, 60000), controller.presignMedia);
router.post('/media/verify', rateLimitMiddleware(30, 60000), controller.verifyMedia);
router.post('/', optionalAuthMiddleware, rateLimitMiddleware(15, 60000), controller.create);
router.post('/:id/helpful', controller.markHelpful);

export default router;
