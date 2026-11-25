import { PrismaClient } from '@prisma/client';
import { adminSeed } from './seeds/admin.seed.js';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting MedStore database seeding...');

  // Seed Admin Credentials only
  await prisma.user.upsert({
    where: { mobile: adminSeed.mobile },
    update: {
      name: adminSeed.name,
      email: adminSeed.email,
      role: 'ADMIN'
    },
    create: {
      id: adminSeed.id,
      mobile: adminSeed.mobile,
      name: adminSeed.name,
      email: adminSeed.email,
      role: 'ADMIN'
    }
  });

  console.log('✓ Admin credentials seeded successfully');
}

main()
  .catch((e) => {
    console.error('Seeding error:', e.message);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
