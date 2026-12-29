import { prisma } from './prisma.js';
import { logger } from '../../observability/logger.js';
import { cache } from '../redis/cache.js';

/**
 * Ensures additive review-media schema elements exist on local dev startups even if
 * `prisma migrate deploy` was not run manually after pulling changes.
 */
export async function ensureReviewMediaSchema(db: any = prisma): Promise<void> {
  try {
    await db.$executeRawUnsafe(`ALTER TYPE "MediaResourceType" ADD VALUE IF NOT EXISTS 'REVIEW'`);
    await db.$executeRawUnsafe(`ALTER TABLE "media_assets" ADD COLUMN IF NOT EXISTS "reviewId" TEXT`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "media_assets_reviewId_idx" ON "media_assets"("reviewId")`);
    await db.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'media_assets_reviewId_fkey'
        ) THEN
          ALTER TABLE "media_assets"
            ADD CONSTRAINT "media_assets_reviewId_fkey"
            FOREIGN KEY ("reviewId") REFERENCES "reviews"("id") ON DELETE SET NULL ON UPDATE CASCADE;
        END IF;
      END $$;
    `);
    await cache.delByPrefix('catalog:product').catch(() => {});
  } catch (err: any) {
    logger.warn(`[DB Bootstrap] Could not auto-ensure review media schema: ${err?.message || err}`);
  }
}
