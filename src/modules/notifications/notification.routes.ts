import { Router } from 'express';
import { NotificationController } from './notification.controller.js';

const router = Router();
const controller = new NotificationController();

router.get('/', controller.getUserNotifications);

export default router;
