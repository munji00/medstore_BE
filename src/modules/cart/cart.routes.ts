import { Router } from 'express';
import { CartController } from './cart.controller.js';
import { validate } from '../../common/middleware/validation.middleware.js';
import { addToCartSchema, updateCartItemSchema, applyCouponSchema } from './cart.validation.js';

const router = Router();
const controller = new CartController();

router.get('/', controller.get);
router.post('/items', validate(addToCartSchema), controller.addItem);
router.patch('/items/:productId', validate(updateCartItemSchema), controller.updateItem);
router.delete('/items/:productId', controller.removeItem);
router.post('/coupon', validate(applyCouponSchema), controller.applyCoupon);
router.delete('/coupon', controller.removeCoupon);
router.delete('/clear', controller.clear);

export default router;
