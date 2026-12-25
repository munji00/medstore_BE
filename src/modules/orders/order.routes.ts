import { Router } from 'express';
import { OrderController } from './order.controller.js';
import { validate } from '../../common/middleware/validation.middleware.js';
import { optionalAuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { rateLimitMiddleware } from '../../common/middleware/rate-limit.middleware.js';
import { cancelOrderSchema } from './order.validation.js';

const router = Router();
const controller = new OrderController();

router.get('/', optionalAuthMiddleware, controller.getAll);
router.get('/:idOrNumber', controller.getOne);
router.post('/:idOrNumber/cancel', validate(cancelOrderSchema), controller.cancel);
router.post('/:idOrNumber/tracking/refresh', rateLimitMiddleware(20, 60000), controller.refreshTracking);
router.get('/:idOrNumber/invoice', controller.getInvoice);

export default router;
