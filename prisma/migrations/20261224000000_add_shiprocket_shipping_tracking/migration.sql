-- Additive-only migration for Shiprocket Shipping API v2 fulfillment & live order tracking
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "srShipmentId" TEXT,
  ADD COLUMN IF NOT EXISTS "srShippingOrderId" TEXT,
  ADD COLUMN IF NOT EXISTS "courierCompanyId" INTEGER,
  ADD COLUMN IF NOT EXISTS "shippingLabelUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "manifestUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "pickupScheduledDate" TEXT,
  ADD COLUMN IF NOT EXISTS "trackingScans" JSONB;

CREATE INDEX IF NOT EXISTS "orders_srShipmentId_idx" ON "orders"("srShipmentId");
CREATE INDEX IF NOT EXISTS "orders_awbNumber_idx" ON "orders"("awbNumber");
