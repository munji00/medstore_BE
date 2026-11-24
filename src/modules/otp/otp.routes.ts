import { Router } from 'express';
import { OtpController } from './otp.controller.js';

const router = Router();
const controller = new OtpController();

router.post('/send', controller.send);
router.post('/verify', controller.verify);

export default router;
