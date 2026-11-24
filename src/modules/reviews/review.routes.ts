import { Router } from 'express';
import { ReviewController } from './review.controller.js';

const router = Router();
const controller = new ReviewController();

router.get('/product/:productId', controller.getByProduct);

export default router;
