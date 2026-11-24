import { Router } from 'express';
import { ShippingController } from './shipping.controller.js';

const router = Router();
const controller = new ShippingController();

router.get('/check-pincode/:pincode', controller.checkPincode);

export default router;
