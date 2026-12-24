-- AlterTable: Add optional keyBenefits array (up to 3 highlight points) to products without affecting existing records
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "keyBenefits" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
