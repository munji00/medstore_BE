import assert from 'node:assert/strict';
import {
  hashAdminPassword,
  verifyAdminPassword,
  ensureAdminCredentials
} from '../src/infrastructure/database/bootstrap-admin.js';
import { ENV } from '../src/config/env.js';

async function runTests() {
  console.log('\n--- 1. Testing Scrypt Admin Password Hashing & Verification ---');
  const hash = hashAdminPassword('StrongPass@2026');
  assert.ok(hash.startsWith('scrypt:'));
  assert.notStrictEqual(hash, 'StrongPass@2026');
  assert.strictEqual(verifyAdminPassword('StrongPass@2026', hash), true);
  assert.strictEqual(verifyAdminPassword('WrongPass', hash), false);
  console.log('  ✓ Admin password hashes with random salt and verifies securely');

  console.log('\n--- 2. Testing ensureAdminCredentials (Empty DB Inserts Once) ---');
  const users: any[] = [];
  const settings: Record<string, any> = {};

  const mockDb = {
    user: {
      findFirst: async ({ where }: any) => users.find(u => u.role === where.role) || null,
      upsert: async ({ where, create, update }: any) => {
        const idx = users.findIndex(u => u.mobile === where.mobile);
        if (idx >= 0) {
          users[idx] = { ...users[idx], ...update };
          return users[idx];
        }
        users.push(create);
        return create;
      }
    },
    setting: {
      findUnique: async ({ where }: any) => settings[where.key] || null,
      create: async ({ data }: any) => {
        settings[data.key] = data;
        return data;
      }
    }
  };

  const firstRun = await ensureAdminCredentials(mockDb);
  assert.strictEqual(firstRun.createdUser, true);
  assert.strictEqual(firstRun.createdCreds, true);
  assert.strictEqual(users.length, 1);
  assert.strictEqual(users[0].role, 'ADMIN');
  assert.strictEqual(settings['admin_username'].value, ENV.ADMIN_USERNAME);
  assert.strictEqual(verifyAdminPassword(ENV.ADMIN_PASSWORD, settings['admin_password_hash'].value), true);
  console.log('  ✓ Inserts ADMIN user and hashed credentials when DB is empty');

  console.log('\n--- 3. Testing ensureAdminCredentials (Idempotent on Subsequent Startups) ---');
  const prevHash = settings['admin_password_hash'].value;
  const secondRun = await ensureAdminCredentials(mockDb);
  assert.strictEqual(secondRun.createdUser, false);
  assert.strictEqual(secondRun.createdCreds, false);
  assert.strictEqual(users.length, 1);
  assert.strictEqual(settings['admin_password_hash'].value, prevHash);
  console.log('  ✓ Does not overwrite or duplicate existing admin credentials');

  console.log('\n========================================');
  console.log('🎉 ALL ADMIN BOOTSTRAP TESTS PASSED!');
  console.log('========================================\n');
}

runTests().catch((err) => {
  console.error('❌ ADMIN BOOTSTRAP TEST FAILED:', err);
  process.exit(1);
});
