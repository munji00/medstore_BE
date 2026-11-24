import { Router } from 'express';
import { userController } from './user.controller.js';
import { validateBody } from '../../common/middleware/validation.middleware.js';
import { updateUserProfileSchema } from './user.validation.js';

const router = Router();

router.get('/profile', (req, res) => userController.getProfile(req, res));
router.put('/profile', validateBody(updateUserProfileSchema), (req, res) => userController.updateProfile(req, res));

export default router;
