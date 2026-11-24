import { Router } from 'express';
import { PricingController } from './pricing.controller.js';

const router = Router();
const controller = new PricingController();

router.post('/calculate', controller.calculate);

export default router;
