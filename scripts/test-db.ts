import { PrismaClient } from '@prisma/client';

async function test() {
  console.log('Testing connection with %40...');
  const p1 = new PrismaClient({
    datasources: { db: { url: 'postgresql://postgres:postgres%40123@localhost:5432/med_store' } }
  });
  try {
    await p1.$connect();
    console.log('SUCCESS: Connected to PostgreSQL with URL-encoded password (%40)');
    await p1.$disconnect();
    return;
  } catch (e: any) {
    console.log('Failed with %40:', e.message);
  }

  console.log('Testing connection with raw @...');
  const p2 = new PrismaClient({
    datasources: { db: { url: 'postgresql://postgres:postgres@123@localhost:5432/med_store' } }
  });
  try {
    await p2.$connect();
    console.log('SUCCESS: Connected to PostgreSQL with raw @');
    await p2.$disconnect();
  } catch (e: any) {
    console.log('Failed with raw @:', e.message);
  }
}

test();
