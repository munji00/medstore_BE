import { Router } from 'express';
import { RefundController } from './refund.controller.js';
import { validate } from '../../common/middleware/validation.middleware.js';
import { createReturnRequestSchema, updateReturnStatusSchema } from './refund.validation.js';

const router = Router();
const controller = new RefundController();

router.get('/', controller.getAll);
router.post('/', validate(createReturnRequestSchema), controller.create);
router.patch('/:id/status', validate(updateReturnStatusSchema), controller.updateStatus);

export default router;
