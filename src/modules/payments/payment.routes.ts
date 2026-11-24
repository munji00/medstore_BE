import { Router } from 'express';
import { PaymentController } from './payment.controller.js';

const router = Router();
const controller = new PaymentController();

router.post('/create-intent', controller.createIntent);
router.post('/verify', controller.verify);

export default router;
