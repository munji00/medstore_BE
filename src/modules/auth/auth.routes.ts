import { Router } from 'express';
import { authController } from './auth.controller.js';
import { validateBody } from '../../common/middleware/validation.middleware.js';
import { requestOtpSchema, verifyOtpSchema } from './auth.validation.js';
import { authMiddleware } from '../../common/middleware/auth.middleware.js';

const router = Router();

router.post('/otp/request', validateBody(requestOtpSchema), (req, res) => authController.requestOtp(req, res));
router.post('/otp/verify', validateBody(verifyOtpSchema), (req, res) => authController.verifyOtp(req, res));
router.get('/me', authMiddleware, (req, res) => authController.me(req, res));

export default router;
