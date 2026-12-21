# Cloudflare R2 Image Storage Integration — SidHerb's E-Commerce

## 1. Architecture Overview

```
Browser (Admin Panel)
  ├─ 1. Client-side validation + Canvas WebP optimization (300w / 600w / 1200w or mobile / desktop)
  ├─ 2. POST /api/v1/admin/media/presign  (Admin JWT + Role Guard + Rate Limit)
  │       └─ Backend creates PENDING rows in PostgreSQL `media_assets` & returns short-lived PUT URLs
  ├─ 3. PUT <presigned R2 URL> (direct browser -> Cloudflare R2 `sidherbs-media`, zero Express proxy)
  ├─ 4. POST /api/v1/admin/media/verify   (Backend executes HeadObject + magic-byte + Sharp validation)
  └─ 5. POST /api/v1/admin/media/register (or Save Product/Combo/Category/Banner/Brand)
          └─ PostgreSQL stores object keys (`products/{id}/{uuid}-600w.webp`), never hostnames

Customer Storefront
  └─ API resolves object keys dynamically using `R2_PUBLIC_BASE_URL`
       └─ <img src="..." srcSet="... 300w, ... 600w, ... 1200w" sizes="..." />
            └─ Direct GET from Cloudflare R2 (`r2.dev` in dev, `images.sidherbspharma.com` in prod)

Compensating & Orphan Cleanup
  └─ Shared-reference guard checks `products`, `product_images`, `product_combos`, `categories`,
     `banners`, `brands`, and `media_assets` before DeleteObject.
     Transient delete failures enqueue retryable BullMQ jobs (`medstore-media-cleanup-queue`).
```

### Key Code Locations
- **R2 Client & Presign/Head/Delete**: `server/src/infrastructure/storage/r2.storage.ts`
- **Dynamic URL & Object-Key Helpers**: `server/src/infrastructure/storage/media-url.ts`
- **Magic-Byte & Sharp Inspector**: `server/src/infrastructure/storage/image-inspector.ts`
- **Media API & Transactions**: `server/src/modules/media/` (`media.routes.ts`, `media.controller.ts`, `media.service.ts`, `media.repository.ts`, `media.validation.ts`)
- **Admin Auth & Role Guard**: `server/src/common/middleware/admin-auth.middleware.ts`
- **BullMQ Cleanup Queue & Worker**: `server/src/infrastructure/queue/queues/media-cleanup.queue.ts`, `server/src/worker.ts`
- **Client Optimizer, R2 Direct PUT & Responsive `<img />`**: `client/src/lib/image-optimizer.ts`, `client/src/lib/r2-upload.ts`, `client/src/components/AdminImageUploader.tsx`, `client/src/components/ResponsiveImage.tsx`

---

## 2. Environment Variables

### Backend (`server/.env` & Render Web/Worker Env)
```env
STORAGE_PROVIDER=r2
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_ACCESS_KEY_ID=your_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
R2_BUCKET_NAME=sidherbs-media
R2_ENDPOINT=https://your_cloudflare_account_id.r2.cloudflarestorage.com
# Initial development public URL; later switch to https://images.sidherbspharma.com
R2_PUBLIC_BASE_URL=https://YOUR_ACTUAL_BUCKET_URL.r2.dev
R2_PRESIGN_EXPIRES_SECONDS=300
MEDIA_MAX_PRODUCT_MB=5
MEDIA_MAX_COMBO_MB=5
MEDIA_MAX_CATEGORY_MB=3
MEDIA_MAX_BANNER_MB=8
MEDIA_MAX_BRAND_MB=3
```
*(Never expose `R2_ACCESS_KEY_ID` or `R2_SECRET_ACCESS_KEY` to `client/` or `VITE_*` variables.)*

### Frontend (`client/.env` & Render Static Site Env)
```env
VITE_API_URL=https://medstore-be.onrender.com
```

---

## 3. Cloudflare Dashboard & Bucket Setup

1. Log in to **Cloudflare Dashboard -> R2 Object Storage**.
2. Create bucket **`sidherbs-media`** (Location: Automatic / APAC as preferred).
3. Keep public read delivery separate from upload credentials.

### 4. R2 API Token Setup (Bucket-Scoped)
1. Go to **R2 -> Manage R2 API Tokens -> Create API token**.
2. Permissions: **Object Read & Write** (do not grant Account Admin).
3. Specify bucket scope: **Apply to specific buckets only -> `sidherbs-media`**.
4. Copy **Access Key ID**, **Secret Access Key**, and your **Account ID** / S3 Endpoint (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`) into `server/.env` and Render environment variables.

### 5. Public Development URL Setup (`r2.dev`)
1. Open **`sidherbs-media` -> Settings -> Public Access -> R2.dev subdomain**.
2. Enable **Public Development URL** (for dev testing only; note Cloudflare `r2.dev` is rate-limited and does not use custom edge cache rules).
3. Set `R2_PUBLIC_BASE_URL` to the assigned `https://pub-xxxx.r2.dev` URL (without trailing slash).

### 6. R2 Bucket CORS Configuration
In **`sidherbs-media` -> Settings -> CORS Policy**, add:
```json
[
  {
    "AllowedOrigins": [
      "https://medstore-fe.onrender.com",
      "https://sidherbspharma.com",
      "https://www.sidherbspharma.com",
      "http://localhost:3000",
      "http://localhost:5173"
    ],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type", "Cache-Control"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```
> **Important:** Do not modify `Content-Type` or `Cache-Control` headers on the client PUT request after presigning; they must match the backend signature verbatim.

---

## 7. Local Development Instructions

```powershell
# 1. Server
cd server
npm install
npm run prisma:migrate:deploy
npm run prisma:generate
npm run dev

# Optional background worker (for BullMQ orphan cleanup retries)
npm run worker

# 2. Client (new terminal)
cd client
npm install
npm run dev
```

---

## 8. Render Environment Setup & Deployment Procedure

1. Add all `R2_*` and `STORAGE_PROVIDER=r2` environment variables to your Render **`medstore-be`** Web Service (and Background Worker if running `npm run worker`).
2. Ensure `CORS_ORIGIN` on `medstore-be` includes `https://medstore-fe.onrender.com`.
3. Ensure **`medstore-be`** Build Command is `npm ci && npm run build` (runs `prisma generate && tsc -p tsconfig.build.json`) and Pre-Deploy / Start runs `npx prisma migrate deploy`.
4. Ensure **`medstore-fe`** has `VITE_API_URL=https://medstore-be.onrender.com` and Build Command `npm ci && npm run build`.
5. Push `dev` branches of both `server` and `client` and trigger deploys.

---

## 9. Database Migration Procedure

The migration `20261220122822_add_r2_media_assets` is 100% additive (creates `media_assets`, adds `brands.imageUrl`, and adds optional metadata columns on `product_images`).

```powershell
cd server
npm run prisma:migrate:status
npm run prisma:migrate:deploy
npx prisma generate
```

---

## 10. Existing Local Image Migration Procedure

The migration script (`server/src/scripts/migrate-local-to-r2.ts`) preserves all original local files during migration.

```powershell
cd server

# Step 1: Preview what will be migrated and detect missing/orphaned local files
npm run media:migrate:r2 -- --dry-run

# Step 2: Run live migration (uploads optimized WebP variants to R2, verifies HeadObject, updates PostgreSQL object keys)
npm run media:migrate:r2

# Step 3: If any uploads failed due to transient network issues, retry only failed items
npm run media:migrate:r2 -- --retry-failed

# Step 4: Verify every migrated DB record exists in R2 before cleaning old local files
npm run media:migrate:r2 -- --verify-only
```
Detailed results are written to `server/logs/r2-migration-report.json`.

---

## 11. Production Custom Domain Transition (`images.sidherbspharma.com`)

Database records store **relative object keys** (e.g., `products/prod_123/<uuid>-600w.webp`), **not** `r2.dev` hostnames.

When ready to go live on `images.sidherbspharma.com`:
1. In **Cloudflare Dashboard -> R2 -> `sidherbs-media` -> Settings -> Custom Domains**, click **Connect Domain** and enter `images.sidherbspharma.com` (domain must be on the same Cloudflare account DNS).
2. Wait for Cloudflare DNS + SSL certificate status to show **Active**.
3. Update `R2_PUBLIC_BASE_URL=https://images.sidherbspharma.com` (and `PUBLIC_ASSET_BASE_URL` if needed) in Render **`medstore-be`** environment variables.
4. Optionally disable the `r2.dev` public development URL in R2 Settings once verified.
5. Clear Redis product/category/banner cache or restart the service—**zero image reuploads or DB updates are required**.

---

## 12. Troubleshooting Common Errors

| Symptom | Cause | Resolution |
|---|---|---|
| Browser `PUT` fails with CORS error | Bucket CORS policy missing frontend origin or `Cache-Control` / `Content-Type` header | Add exact origin & `AllowedHeaders: ["Content-Type", "Cache-Control"]` in R2 CORS settings. |
| `403 SignatureDoesNotMatch` on `PUT` | Signed headers mismatch or clock/key mismatch | Verify `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_ENDPOINT` and do not alter headers from `requiredHeaders`. |
| `401` / `403` on `/admin/media/presign` | Missing/expired admin JWT or non-admin token | Log out and sign back in via `/admin/login`. |
| `400 SVG files are rejected` | SVG upload attempted | Upload JPEG, PNG, WebP, or AVIF instead. |
| `400 File size exceeds limit` | Exceeds category max (`5MB` product/combo, `3MB` category/brand, `8MB` banner) | Reduce source dimensions or let client optimizer re-encode to WebP. |

---

## 13. Rollback Procedure

1. **Before running migration / if R2 credentials have an issue**: set `STORAGE_PROVIDER=local` in `server` environment variables and restart to fall back to `LocalStorageService` while troubleshooting R2.
2. **Database rollback**: `20261220122822_add_r2_media_assets` is purely additive; existing `products`, `product_combos`, `categories`, and `banners` tables remain intact and compatible. Keep original files in `client/public/uploads` until `--verify-only` confirms 100% object availability in R2.

---

## 14. Manual Integration Test Checklist (Actual `sidherbs-media` Bucket)

- [ ] Confirm `R2_*` env vars are set in `server/.env` and Render `medstore-be` and bucket CORS policy includes `http://localhost:3000` and `https://medstore-fe.onrender.com`.
- [ ] Log in to `/admin/login`, open **Products -> Add Product -> Images**, upload a primary image + 2 gallery images, verify progress bar (`0-100%`), preview thumbnails, reorder arrows, and "Set as Primary" star button.
- [ ] Save the product and inspect Network tab on storefront `/` and `/product/:slug`: confirm images load with `200 OK` directly from `R2_PUBLIC_BASE_URL/products/<id>/<uuid>-*.webp` with `Cache-Control: public, max-age=31536000, immutable`.
- [ ] Test **Combos** (`/admin/combos` and Product modal Combos tab), **Categories** (`/admin/categories`), **Brands** (`/admin/brands`), and **Banners** (`/admin/banners`).
- [ ] Replace a product image and verify the new image loads while the old unreferenced R2 object is removed from `sidherbs-media`.
- [ ] Attempt uploading an `.svg` file -> confirm UI rejects with security error before R2 upload.
- [ ] Delete a test product -> confirm `MediaAsset` / R2 objects are cleaned up while shared images remain intact.
