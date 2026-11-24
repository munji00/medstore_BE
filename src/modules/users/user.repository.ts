import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';

export class UserRepository {
  async findById(id: string) {
    try {
      const user = await prisma.user.findUnique({ where: { id } });
      if (user) return user;
    } catch (e) {}
    return store.users.find(u => u.id === id) || null;
  }

  async updateProfile(id: string, data: { name?: string; email?: string }) {
    try {
      const user = await prisma.user.update({
        where: { id },
        data
      });
      return user;
    } catch (e) {}
    const user = store.users.find(u => u.id === id);
    if (user) {
      if (data.name) user.name = data.name;
      if (data.email) user.email = data.email;
    }
    return user || null;
  }
}

export const userRepository = new UserRepository();
