import { Router } from 'express';
import { ImageController } from './image.controller.js';

const router = Router();
const controller = new ImageController();

router.get('/product/:productId', controller.getForProduct);

export default router;
