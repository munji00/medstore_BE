import { PrismaClient } from '@prisma/client';
import { categoriesSeed } from './seeds/categories.seed.js';
import { productsSeed } from './seeds/products.seed.js';
import { couponsSeed } from './seeds/coupons.seed.js';
import { settingsSeed } from './seeds/settings.seed.js';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting MedStore database seeding...');

  // 1. Seed Categories
  for (const cat of categoriesSeed) {
    await prisma.category.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, count: cat.count },
      create: cat
    });
  }
  console.log('✓ Categories seeded');

  // 2. Seed Products
  for (const prod of productsSeed) {
    await prisma.product.upsert({
      where: { slug: prod.slug },
      update: prod,
      create: prod
    });
  }
  console.log('✓ Products seeded');

  // 3. Seed Coupons
  for (const c of couponsSeed) {
    await prisma.coupon.upsert({
      where: { code: c.code },
      update: { ...c, type: c.type as any, endsAt: new Date('2027-12-31T23:59:59Z') },
      create: { ...c, type: c.type as any, endsAt: new Date('2027-12-31T23:59:59Z') }
    });
  }
  console.log('✓ Coupons seeded');

  // 4. Seed Settings
  for (const s of settingsSeed) {
    await prisma.setting.upsert({
      where: { key: s.key },
      update: { value: s.value, description: s.description },
      create: s
    });
  }
  console.log('✓ Settings seeded');

  console.log('🎉 Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('Seeding error (offline/fallback mode active):', e.message);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
