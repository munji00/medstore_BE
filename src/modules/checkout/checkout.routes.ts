import { Router } from 'express';
import { CheckoutController } from './checkout.controller.js';

const router = Router();
const controller = new CheckoutController();

router.post('/process', controller.process);

export default router;
