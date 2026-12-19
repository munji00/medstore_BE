import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { ENV } from '../../config/env.js';
import { logger } from '../../observability/logger.js';

export function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyAdminPassword(password: string, storedHash: string): boolean {
  if (!storedHash) return false;
  if (!storedHash.startsWith('scrypt:')) {
    return password === storedHash;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Ensures default admin user & hashed admin login credentials exist in DB on startup
 * if none are currently present. Never overwrites existing admin records/credentials.
 */
export async function ensureAdminCredentials(db: any = prisma): Promise<{
  createdUser: boolean;
  createdCreds: boolean;
}> {
  let createdUser = false;
  let createdCreds = false;

  try {
    const existingAdmin = await db.user.findFirst({
      where: { role: 'ADMIN' }
    });

    if (!existingAdmin) {
      await db.user.upsert({
        where: { mobile: ENV.ADMIN_MOBILE },
        update: {
          name: 'System Admin',
          email: ENV.ADMIN_EMAIL,
          role: 'ADMIN'
        },
        create: {
          id: 'admin_root',
          mobile: ENV.ADMIN_MOBILE,
          name: 'System Admin',
          email: ENV.ADMIN_EMAIL,
          role: 'ADMIN'
        }
      });
      createdUser = true;
      logger.info(`[DB Bootstrap] Inserted default ADMIN user (${ENV.ADMIN_EMAIL})`);
    }

    const [existingUserSetting, existingPassSetting] = await Promise.all([
      db.setting.findUnique({ where: { key: 'admin_username' } }),
      db.setting.findUnique({ where: { key: 'admin_password_hash' } })
    ]);

    if (!existingUserSetting) {
      await db.setting.create({
        data: {
          key: 'admin_username',
          value: ENV.ADMIN_USERNAME,
          description: 'Admin panel login username'
        }
      });
      createdCreds = true;
    }

    if (!existingPassSetting) {
      await db.setting.create({
        data: {
          key: 'admin_password_hash',
          value: hashAdminPassword(ENV.ADMIN_PASSWORD),
          description: 'Hashed admin panel login password'
        }
      });
      createdCreds = true;
    }

    if (createdCreds) {
      logger.info(`[DB Bootstrap] Inserted initial admin credentials for "${ENV.ADMIN_USERNAME}"`);
    } else if (!createdUser) {
      logger.debug('[DB Bootstrap] Admin credentials already present in database');
    }
  } catch (err: any) {
    logger.warn(`[DB Bootstrap] Skipped admin credential check: ${err?.message || err}`);
  }

  return { createdUser, createdCreds };
}
