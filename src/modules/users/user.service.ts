import { userRepository } from './user.repository.js';
import { AppError } from '../../common/errors/app.error.js';

export class UserService {
  async getProfile(userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError('User profile not found', 404);
    }
    return user;
  }

  async updateProfile(userId: string, data: { name?: string; email?: string }) {
    return userRepository.updateProfile(userId, data);
  }
}

export const userService = new UserService();
