import { Router } from 'express';
import { CouponController } from './coupon.controller.js';
import { validate } from '../../common/middleware/validation.middleware.js';
import { createCouponSchema, validateCouponSchema } from './coupon.validation.js';

const router = Router();
const controller = new CouponController();

router.get('/', controller.getAll);
router.post('/', validate(createCouponSchema), controller.create);
router.post('/validate', validate(validateCouponSchema), controller.validate);
router.patch('/:id/toggle', controller.toggle);

export default router;
