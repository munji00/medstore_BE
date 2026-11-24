import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';

export class AuthRepository {
  async findUserByMobile(mobile: string) {
    try {
      const clean = mobile.replace(/\D/g, '').slice(-10);
      const user = await prisma.user.findFirst({
        where: { mobile: { contains: clean } }
      });
      if (user) return user;
    } catch (e) {
      // Fallback to store
    }
    return store.users.find(u => u.mobile.replace(/\D/g, '').endsWith(mobile.replace(/\D/g, '').slice(-10))) || null;
  }

  async createUser(data: { mobile: string; name?: string }) {
    try {
      const user = await prisma.user.create({
        data: {
          mobile: data.mobile,
          name: data.name || 'Customer'
        }
      });
      return user;
    } catch (e) {
      // Fallback to store
    }
    const newUser = {
      id: `usr_${Date.now()}`,
      mobile: data.mobile,
      name: data.name || 'Customer',
      createdAt: new Date().toISOString()
    };
    store.users.push(newUser);
    return newUser;
  }
}

export const authRepository = new AuthRepository();
