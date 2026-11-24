import { Request, Response } from 'express';
import { userService } from './user.service.js';
import { ApiResponse } from '../../common/utils/api-response.js';
import { handleError } from '../../common/errors/error.handler.js';

export class UserController {
  async getProfile(req: Request, res: Response) {
    try {
      const userId = (req as any).user?.id || (req.headers['x-user-id'] as string) || 'usr_1';
      const user = await userService.getProfile(userId);
      return ApiResponse.success(res, user);
    } catch (err) {
      return handleError(res, err);
    }
  }

  async updateProfile(req: Request, res: Response) {
    try {
      const userId = (req as any).user?.id || (req.headers['x-user-id'] as string) || 'usr_1';
      const updated = await userService.updateProfile(userId, req.body);
      return ApiResponse.success(res, updated, 'Profile updated successfully');
    } catch (err) {
      return handleError(res, err);
    }
  }
}

export const userController = new UserController();
