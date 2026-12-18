import { Router } from 'express';
import { otpController } from './otp.controller.js';

const router = Router();

router.post('/send', otpController.send);
router.post('/verify', otpController.verify);
router.post('/resend', otpController.resend);

export default router;
