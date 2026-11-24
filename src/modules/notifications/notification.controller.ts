import { Request, Response } from 'express';
import { NotificationService } from './notification.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';

export class NotificationController {
  private service = new NotificationService();

  getUserNotifications = async (req: Request, res: Response) => {
    const userId = (req as any).user?.id || 'usr_1';
    const notifications = await this.service.getUserNotifications(userId);
    return ApiResponse.success(res, notifications);
  };
}
