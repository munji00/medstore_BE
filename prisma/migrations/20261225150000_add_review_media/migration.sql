-- AlterEnum
ALTER TYPE "MediaResourceType" ADD VALUE IF NOT EXISTS 'REVIEW';

-- AlterTable
ALTER TABLE "media_assets" ADD COLUMN IF NOT EXISTS "reviewId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "media_assets_reviewId_idx" ON "media_assets"("reviewId");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'media_assets_reviewId_fkey'
  ) THEN
    ALTER TABLE "media_assets"
      ADD CONSTRAINT "media_assets_reviewId_fkey"
      FOREIGN KEY ("reviewId") REFERENCES "reviews"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
