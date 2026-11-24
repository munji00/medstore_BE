import { Router } from 'express';
import { VariantController } from './variant.controller.js';

const router = Router();
const controller = new VariantController();

router.get('/product/:productId', controller.getByProduct);

export default router;
