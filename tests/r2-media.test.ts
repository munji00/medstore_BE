import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import './setup.js';
import { app } from '../src/app.js';
import { ENV } from '../src/config/env.js';
import {
  R2StorageService,
  validateR2Config
} from '../src/infrastructure/storage/r2.storage.js';
import {
  extractR2ObjectKey,
  resolvePublicMediaUrl,
  resolveResponsiveSrcSet,
  toStoredMediaRef
} from '../src/infrastructure/storage/media-url.js';
import { detectImageSignature, optimizeBufferToWebpVariants } from '../src/infrastructure/storage/image-inspector.js';
import { MediaService, buildVariantsSummary } from '../src/modules/media/media.service.js';
import { PresignMediaSchema, PresignReviewMediaSchema } from '../src/modules/media/media.validation.js';
import { runLocalToR2Migration } from '../src/scripts/migrate-local-to-r2.js';
import { prisma } from '../src/infrastructure/database/prisma.js';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.stack || err.message}`);
  }
}

async function invokeApp(
  method: string,
  url: string,
  body?: any,
  headers: Record<string, string> = {}
): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const req: any = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
    };
    req.body = body;
    req.query = {};
    req.params = {};
    req.ip = '127.0.0.1';
    req.socket = { remoteAddress: '127.0.0.1' };
    req.get = (name: string) => req.headers[name.toLowerCase()];

    const res: any = {
      statusCode: 200,
      headers: {} as Record<string, any>,
      setHeader(k: string, v: any) {
        this.headers[k.toLowerCase()] = v;
      },
      getHeader(k: string) {
        return this.headers[k.toLowerCase()];
      },
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(data: any) {
        resolve({ status: this.statusCode, json: data });
        return this;
      },
      send(data: any) {
        let parsed = data;
        try {
          if (typeof data === 'string') parsed = JSON.parse(data);
        } catch {}
        resolve({ status: this.statusCode, json: parsed });
        return this;
      },
      end(data?: any) {
        resolve({ status: this.statusCode, json: data });
      }
    };

    try {
      (app as any)(req, res, (err: any) => {
        if (err) reject(err);
      });
    } catch (err) {
      reject(err);
    }
  });
}

function createInMemoryMockR2() {
  const objects = new Map<string, { buffer: Buffer; contentType: string; cacheControl: string }>();
  const deleteCalls: string[] = [];

  const service: any = {
    isConfigured: () => true,
    getPublicUrl: (key: string) => `https://pub-mock.r2.dev/${key}`,
    uploadBuffer: async (key: string, buffer: Buffer, contentType: string, cacheControl = 'public, max-age=31536000, immutable') => {
      objects.set(key, { buffer, contentType, cacheControl });
      return key;
    },
    generatePresignedPutUrl: async ({ objectKey, contentType, expiresInSeconds = 300, cacheControl = 'public, max-age=31536000, immutable' }: any) => ({
      uploadUrl: `https://mock-r2.cloudflarestorage.com/sidherbs-media/${objectKey}?X-Amz-Expires=${expiresInSeconds}`,
      objectKey,
      publicUrl: `https://pub-mock.r2.dev/${objectKey}`,
      expiresInSeconds,
      expiresAt: new Date(Date.now() + expiresInSeconds * 1000).toISOString(),
      requiredHeaders: {
        'Content-Type': contentType,
        'Cache-Control': cacheControl
      }
    }),
    headObject: async (key: string) => {
      const obj = objects.get(key);
      if (!obj) return { exists: false };
      return {
        exists: true,
        contentType: obj.contentType,
        contentLength: obj.buffer.length,
        cacheControl: obj.cacheControl
      };
    },
    exists: async (key: string) => objects.has(key),
    getObjectBytes: async (key: string) => objects.get(key)?.buffer ?? null,
    deleteFile: async (keyOrUrl: string) => {
      const key = extractR2ObjectKey(keyOrUrl) || keyOrUrl;
      deleteCalls.push(key);
      return objects.delete(key);
    },
    _objects: objects,
    _deleteCalls: deleteCalls
  };

  return service;
}

async function runTests() {
  console.log('\n======================================================');
  console.log('🧪 RUNNING CLOUDFLARE R2 MEDIA INTEGRATION TEST SUITE');
  console.log('======================================================');

  const validPngBuffer = await sharp({
    create: { width: 800, height: 800, channels: 4, background: { r: 23, g: 78, b: 55, alpha: 1 } }
  })
    .png()
    .toBuffer();

  const validWebpBuffer = await sharp({
    create: { width: 900, height: 600, channels: 4, background: { r: 230, g: 200, b: 50, alpha: 0.9 } }
  })
    .webp({ quality: 82 })
    .toBuffer();

  await test('1. R2 configuration validates required variables without exposing secrets', () => {
    const invalid = validateR2Config({
      accountId: '',
      accessKeyId: '',
      secretAccessKey: '',
      bucketName: 'sidherbs-media',
      endpoint: '',
      publicBaseUrl: '',
      presignExpiresSeconds: 300
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.missing.includes('R2_ACCOUNT_ID'));
    assert.ok(invalid.missing.includes('R2_ACCESS_KEY_ID'));
    assert.ok(invalid.missing.includes('R2_SECRET_ACCESS_KEY'));
    assert.ok(invalid.missing.includes('R2_PUBLIC_BASE_URL'));

    const valid = validateR2Config({
      accountId: 'acc123',
      accessKeyId: 'key123',
      secretAccessKey: 'sec123',
      bucketName: 'sidherbs-media',
      endpoint: 'https://acc123.r2.cloudflarestorage.com',
      publicBaseUrl: 'https://pub-123.r2.dev',
      presignExpiresSeconds: 300
    });
    assert.equal(valid.valid, true);
    assert.equal(valid.missing.length, 0);

    const svc = new R2StorageService({
      accountId: 'acc123',
      accessKeyId: 'key123',
      secretAccessKey: 'sec123',
      bucketName: 'sidherbs-media',
      endpoint: 'https://acc123.r2.cloudflarestorage.com',
      publicBaseUrl: 'https://pub-123.r2.dev'
    });
    assert.equal(svc.isConfigured(), true);
  });

  await test('2. Presigned URL generation returns random immutable keys and consistent signed headers', async () => {
    const mockR2 = createInMemoryMockR2();
    const pendingRows: any[] = [];
    const mockRepo: any = {
      createPendingAssets: async (rows: any[]) => {
        pendingRows.push(...rows);
        return rows;
      }
    };

    const svc = new MediaService(mockR2, mockRepo);
    const res = await svc.generatePresignedUrls({
      resourceType: 'PRODUCT',
      resourceId: 'prod_12345',
      files: [
        { variant: '300w', mimeType: 'image/webp', fileSize: 24500, width: 300, height: 300, isPrimary: true },
        { variant: '600w', mimeType: 'image/webp', fileSize: 58200, width: 600, height: 600, isPrimary: true }
      ]
    });

    assert.equal(res.uploads.length, 2);
    assert.match(res.uploads[0].objectKey, /^products\/prod_12345\/[0-9a-f-]+-300w\.webp$/);
    assert.match(res.uploads[1].objectKey, /^products\/prod_12345\/[0-9a-f-]+-600w\.webp$/);
    assert.equal(res.uploads[0].requiredHeaders['Content-Type'], 'image/webp');
    assert.equal(res.uploads[0].requiredHeaders['Cache-Control'], 'public, max-age=31536000, immutable');
    assert.equal(pendingRows.length, 2);
    assert.equal(pendingRows[0].status, undefined); // repo sets PENDING
  });

  await test('3. Authentication & authorization block unauthenticated and non-admin callers on media endpoints', async () => {
    const noAuth = await invokeApp('POST', '/api/v1/admin/media/presign', {
      resourceType: 'PRODUCT',
      resourceId: 'prod_1',
      files: [{ mimeType: 'image/webp', fileSize: 1000 }]
    });
    assert.equal(noAuth.status, 401);

    const customerToken = jwt.sign({ id: 'u1', role: 'CUSTOMER', mobile: '+919999999999' }, ENV.JWT_SECRET);
    const forbidden = await invokeApp(
      'POST',
      '/api/v1/admin/media/presign',
      {
        resourceType: 'PRODUCT',
        resourceId: 'prod_1',
        files: [{ mimeType: 'image/webp', fileSize: 1000 }]
      },
      { Authorization: `Bearer ${customerToken}` }
    );
    assert.equal(forbidden.status, 403);

    const adminToken = jwt.sign({ id: 'admin_1', role: 'ADMIN', username: 'admin' }, ENV.JWT_SECRET);
    const badPayloadAdmin = await invokeApp(
      'POST',
      '/api/v1/admin/media/presign',
      {
        resourceType: 'PRODUCT',
        resourceId: 'prod_1',
        files: [{ mimeType: 'image/svg+xml', fileSize: 1000 }]
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(badPayloadAdmin.status, 400);
  });

  await test('4. Invalid MIME types (SVG/HTML) and path traversal resourceIds are rejected', () => {
    const svgRes = PresignMediaSchema.safeParse({
      resourceType: 'PRODUCT',
      resourceId: 'prod_1',
      files: [{ mimeType: 'image/svg+xml', fileSize: 1024 }]
    });
    assert.equal(svgRes.success, false);

    const traversalRes = PresignMediaSchema.safeParse({
      resourceType: 'PRODUCT',
      resourceId: '../../etc/passwd',
      files: [{ mimeType: 'image/webp', fileSize: 1024 }]
    });
    assert.equal(traversalRes.success, false);

    const svgSig = detectImageSignature(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
    assert.equal(svgSig.valid, false);
  });

  await test('5. Oversized files are rejected per category limit (Product 5MB, Category 3MB, Banner 8MB)', () => {
    const overProduct = PresignMediaSchema.safeParse({
      resourceType: 'PRODUCT',
      resourceId: 'prod_1',
      files: [{ mimeType: 'image/webp', fileSize: 6 * 1024 * 1024 }]
    });
    assert.equal(overProduct.success, false);

    const overCategory = PresignMediaSchema.safeParse({
      resourceType: 'CATEGORY',
      resourceId: 'cat_1',
      files: [{ mimeType: 'image/webp', fileSize: 4 * 1024 * 1024 }]
    });
    assert.equal(overCategory.success, false);

    const okBanner = PresignMediaSchema.safeParse({
      resourceType: 'BANNER',
      resourceId: 'banner_1',
      files: [{ mimeType: 'image/webp', fileSize: 7 * 1024 * 1024 }]
    });
    assert.equal(okBanner.success, true);
  });

  await test('6. Missing R2 object and spoofed content fail verification & trigger R2 cleanup', async () => {
    const mockR2 = createInMemoryMockR2();
    const statusUpdates: Array<{ id: string; status: string }> = [];
    const assetStore = new Map<string, any>([
      [
        '11111111-1111-4111-8111-111111111111',
        {
          id: '11111111-1111-4111-8111-111111111111',
          resourceType: 'PRODUCT',
          resourceId: 'prod_1',
          objectKey: 'products/prod_1/missing.webp',
          status: 'PENDING',
          deletedAt: null
        }
      ],
      [
        '22222222-2222-4222-8222-222222222222',
        {
          id: '22222222-2222-4222-8222-222222222222',
          resourceType: 'PRODUCT',
          resourceId: 'prod_1',
          objectKey: 'products/prod_1/spoofed.webp',
          status: 'PENDING',
          deletedAt: null
        }
      ]
    ]);

    const mockRepo: any = {
      findByIds: async (ids: string[]) => ids.map((id) => assetStore.get(id)).filter(Boolean),
      updateStatus: async (id: string, status: string, extra?: any) => {
        statusUpdates.push({ id, status });
        const row = { ...assetStore.get(id), status, ...extra };
        assetStore.set(id, row);
        return row;
      }
    };

    const svc = new MediaService(mockR2, mockRepo);

    // Missing object in R2
    await assert.rejects(
      () => svc.verifyUploadedAssets(['11111111-1111-4111-8111-111111111111']),
      /missing in R2/i
    );
    assert.equal(assetStore.get('11111111-1111-4111-8111-111111111111').status, 'FAILED');

    // Spoofed SVG disguised as .webp uploaded to R2
    await mockR2.uploadBuffer('products/prod_1/spoofed.webp', Buffer.from('<svg><script>xss</script></svg>'), 'image/webp');
    await assert.rejects(
      () => svc.verifyUploadedAssets(['22222222-2222-4222-8222-222222222222']),
      /SVG/i
    );
    assert.equal(mockR2._objects.has('products/prod_1/spoofed.webp'), false);
    assert.ok(mockR2._deleteCalls.includes('products/prod_1/spoofed.webp'));
  });

  await test('7. Valid R2 object passes magic-byte + Sharp verification and creates deduplicated responsive WebP variants', async () => {
    const variants800 = await optimizeBufferToWebpVariants(validPngBuffer, 'PRODUCT');
    assert.equal(variants800.length, 3); // 800px PNG -> 300w, 600w, 800w (never upscales to 1200w!)
    assert.deepEqual(
      variants800.map((v) => v.width),
      [300, 600, 800]
    );
    assert.equal(variants800[0].mimeType, 'image/webp');

    const smallPngBuffer = await sharp({
      create: { width: 500, height: 500, channels: 4, background: { r: 23, g: 78, b: 55, alpha: 1 } }
    })
      .png()
      .toBuffer();
    const variants500 = await optimizeBufferToWebpVariants(smallPngBuffer, 'PRODUCT');
    assert.equal(variants500.length, 2); // 500px PNG -> 300w and 500w (deduplicated, never emits duplicate 500w!)
    assert.deepEqual(
      variants500.map((v) => v.width),
      [300, 500]
    );

    const mockR2 = createInMemoryMockR2();
    const key = 'products/prod_1/good-600w.webp';
    await mockR2.uploadBuffer(key, validWebpBuffer, 'image/webp');

    const assetStore = new Map<string, any>([
      [
        '33333333-3333-4333-8333-333333333333',
        {
          id: '33333333-3333-4333-8333-333333333333',
          groupId: 'grp-1',
          resourceType: 'PRODUCT',
          resourceId: 'prod_1',
          objectKey: key,
          variant: '600w',
          format: 'webp',
          mimeType: 'image/webp',
          fileSize: validWebpBuffer.length,
          status: 'PENDING',
          deletedAt: null,
          sortOrder: 0,
          isPrimary: true
        }
      ]
    ]);
    const mockRepo: any = {
      findByIds: async (ids: string[]) => ids.map((id) => assetStore.get(id)).filter(Boolean),
      updateStatus: async (id: string, status: string, extra?: any) => {
        const row = { ...assetStore.get(id), status, ...extra };
        assetStore.set(id, row);
        return row;
      }
    };

    const svc = new MediaService(mockR2, mockRepo);
    const verified = await svc.verifyUploadedAssets(['33333333-3333-4333-8333-333333333333']);
    assert.equal(verified.length, 1);
    assert.equal(verified[0].status, 'VERIFIED');
    assert.equal(verified[0].width, 900);
    assert.equal(verified[0].height, 600);

    // Also test Range prefix optimization path for large files (>64KB prefix)
    const { inspectImagePrefix } = await import('../src/infrastructure/storage/image-inspector.js');
    const prefixCheck = await inspectImagePrefix(validPngBuffer.subarray(0, 64), 250000);
    assert.equal(prefixCheck.valid, true);
    assert.equal(prefixCheck.format, 'png');
    assert.equal(prefixCheck.width, 800);
    assert.equal(prefixCheck.height, 800);
    assert.equal(prefixCheck.fileSize, 250000);
  });

  await test('8. Image replacement & deletion enforce shared-image protection', async () => {
    const mockR2 = createInMemoryMockR2();
    const sharedKey = 'products/prod_1/shared-600w.webp';
    const uniqueKey = 'products/prod_1/unique-600w.webp';
    await mockR2.uploadBuffer(sharedKey, validWebpBuffer, 'image/webp');
    await mockR2.uploadBuffer(uniqueKey, validWebpBuffer, 'image/webp');

    const mockRepo: any = {
      countActiveReferences: async (key: string) => (key === sharedKey ? 2 : 0)
    };

    const svc = new MediaService(mockR2, mockRepo);
    const res = await svc.safeDeleteObjectKeys([sharedKey, uniqueKey], 'test_delete');

    assert.deepEqual(res.skippedSharedKeys, [sharedKey]);
    assert.deepEqual(res.deletedKeys, [uniqueKey]);
    assert.equal(mockR2._objects.has(sharedKey), true);
    assert.equal(mockR2._objects.has(uniqueKey), false);
  });

  await test('9. URL construction and zero-reupload domain switch (r2.dev -> images.sidherbspharma.com)', () => {
    const objectKey = 'products/prod_99/uuid-600w.webp';

    // Stored in DB without domain
    assert.equal(toStoredMediaRef(`https://pub-abc.r2.dev/${objectKey}`), objectKey);
    assert.equal(extractR2ObjectKey(`https://images.sidherbspharma.com/${objectKey}`), objectKey);

    // Dynamic URL derivation from R2_PUBLIC_BASE_URL
    assert.equal(
      resolvePublicMediaUrl(objectKey, 'https://pub-abc.r2.dev'),
      `https://pub-abc.r2.dev/${objectKey}`
    );
    assert.equal(
      resolvePublicMediaUrl(objectKey, 'https://images.sidherbspharma.com'),
      `https://images.sidherbspharma.com/${objectKey}`
    );
  });

  await test('10. Responsive srcSet and variant grouping deduplicate widths cleanly', () => {
    const srcSet = resolveResponsiveSrcSet(
      [
        { variant: '300w', objectKey: 'products/p1/a-300w.webp', width: 300 },
        { variant: '600w', objectKey: 'products/p1/a-600w.webp', width: 600 },
        { variant: '1200w', objectKey: 'products/p1/a-600w.webp', width: 600 }
      ],
      'https://images.sidherbspharma.com'
    );
    assert.equal(
      srcSet,
      'https://images.sidherbspharma.com/products/p1/a-300w.webp 300w, https://images.sidherbspharma.com/products/p1/a-600w.webp 600w'
    );

    const groups = buildVariantsSummary(
      [
        {
          id: 'a1',
          groupId: 'g1',
          resourceType: 'PRODUCT',
          resourceId: 'p1',
          objectKey: 'products/p1/a-300w.webp',
          variant: '300w',
          width: 300,
          height: 300,
          format: 'webp',
          mimeType: 'image/webp',
          fileSize: 1000,
          status: 'VERIFIED',
          isPrimary: true,
          sortOrder: 0
        },
        {
          id: 'a2',
          groupId: 'g1',
          resourceType: 'PRODUCT',
          resourceId: 'p1',
          objectKey: 'products/p1/a-600w.webp',
          variant: '600w',
          width: 600,
          height: 600,
          format: 'webp',
          mimeType: 'image/webp',
          fileSize: 2000,
          status: 'VERIFIED',
          isPrimary: true,
          sortOrder: 0
        }
      ],
      'https://images.sidherbspharma.com'
    );
    assert.equal(groups.length, 1);
    assert.equal(groups[0].publicUrl, 'https://images.sidherbspharma.com/products/p1/a-600w.webp');
  });

  await test('11. Local-to-R2 migration supports dry-run without deleting local files & supports retry after failure', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidherbs-r2-mig-'));
    const productsDir = path.join(tmpDir, 'products');
    const orphanDir = path.join(tmpDir, 'banners');
    fs.mkdirSync(productsDir, { recursive: true });
    fs.mkdirSync(orphanDir, { recursive: true });

    const localProdFile = path.join(productsDir, 'test-prod.png');
    const orphanFile = path.join(orphanDir, 'unused-banner.png');
    fs.writeFileSync(localProdFile, validPngBuffer);
    fs.writeFileSync(orphanFile, validPngBuffer);

    const reportPath = path.join(tmpDir, 'report.json');
    const prodRecord: any = {
      id: 'prod_mig_1',
      primaryImage: '/uploads/products/test-prod.png',
      secondaryImage: '/uploads/products/test-prod.png',
      galleryImages: ['/uploads/products/test-prod.png'],
      bottomImages: [],
      images: []
    };

    const mockDb: any = {
      product: {
        findMany: async () => [prodRecord],
        update: async ({ data }: any) => Object.assign(prodRecord, data)
      },
      productCombo: { findMany: async () => [], update: async () => {} },
      category: { findMany: async () => [], update: async () => {} },
      banner: { findMany: async () => [], update: async () => {} },
      brand: { findMany: async () => [], update: async () => {} }
    };

    const mockR2 = createInMemoryMockR2();
    let assetSeq = 0;
    const mockRepo: any = {
      createVerifiedAsset: async (row: any) => ({
        ...row,
        id: row.id || `asset_mig_${++assetSeq}`,
        status: 'VERIFIED',
        createdAt: new Date(),
        updatedAt: new Date()
      })
    };
    const mockMedia = new MediaService(mockR2, mockRepo);
    (mockMedia as any).resolveResourceFk = async () => ({
      existsInDb: true,
      fkFields: { productId: 'prod_mig_1', comboId: null, categoryId: null, bannerId: null, brandId: null }
    });

    // Dry run must NOT modify DB or upload or delete files
    const dryReport = await runLocalToR2Migration(
      { dryRun: true, uploadsDir: tmpDir, reportPath },
      { db: mockDb, r2: mockR2, media: mockMedia }
    );
    assert.equal(dryReport.counts.dryRunPlanned, 1);
    assert.equal(dryReport.counts.orphanedLocalFiles, 1);
    assert.equal(prodRecord.primaryImage, '/uploads/products/test-prod.png');
    assert.equal(fs.existsSync(localProdFile), true);
    assert.equal(mockR2._objects.size, 0);

    // Simulated failure run -> records failedRefs
    const failingR2: any = {
      ...mockR2,
      uploadBuffer: async () => {
        throw new Error('Simulated R2 outage');
      }
    };
    const failMedia = new MediaService(failingR2, mockRepo);
    const failReport = await runLocalToR2Migration(
      { dryRun: false, uploadsDir: tmpDir, reportPath },
      { db: mockDb, r2: failingR2, media: failMedia }
    );
    assert.equal(failReport.counts.failures, 1);
    assert.equal(failReport.failedRefs.length, 1);
    assert.equal(prodRecord.primaryImage, '/uploads/products/test-prod.png');

    // Retry failed run with healthy R2 -> succeeds and keeps original local files untouched
    // Note: prevent real DB resolveResourceFk query during unit test
    (mockMedia as any).resolveResourceFk = async () => ({
      existsInDb: true,
      fkFields: { productId: 'prod_mig_1', comboId: null, categoryId: null, bannerId: null, brandId: null }
    });
    const retryReport = await runLocalToR2Migration(
      { dryRun: false, retryFailed: true, uploadsDir: tmpDir, reportPath },
      { db: mockDb, r2: mockR2, media: mockMedia }
    );
    assert.equal(retryReport.counts.migrated, 1);
    assert.equal(retryReport.counts.failures, 0);
    assert.match(prodRecord.primaryImage, /^products\/prod_mig_1\/[0-9a-f-]+-600w\.webp$/);
    assert.equal(fs.existsSync(localProdFile), true);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  await test('12. Resource media deletion purges all variants in R2 when owned MediaAssets are excluded and protects shared keys', async () => {
    const mockR2 = createInMemoryMockR2();
    const keys = [
      'products/prod_del_1/uuid-300w.webp',
      'products/prod_del_1/uuid-600w.webp',
      'products/prod_del_1/uuid-1200w.webp',
      'products/shared/keep-600w.webp'
    ];
    for (const k of keys) {
      await mockR2.uploadBuffer(k, validWebpBuffer, 'image/webp');
    }

    const activeAssetRows = new Map<string, string[]>([
      ['products/prod_del_1/uuid-300w.webp', ['a1']],
      ['products/prod_del_1/uuid-600w.webp', ['a2']],
      ['products/prod_del_1/uuid-1200w.webp', ['a3']],
      ['products/shared/keep-600w.webp', ['a4', 'a5_other_product']]
    ]);

    const mockRepo: any = {
      countActiveReferences: async (key: string, excludeIds: string[] = []) => {
        const owners = activeAssetRows.get(key) || [];
        return owners.filter((id) => !excludeIds.includes(id)).length;
      }
    };

    const svc = new MediaService(mockR2, mockRepo);
    const res = await svc.safeDeleteObjectKeys(keys, 'product_deleted', ['a1', 'a2', 'a3', 'a4']);

    assert.equal(res.deletedKeys.length, 3);
    assert.deepEqual(res.skippedSharedKeys, ['products/shared/keep-600w.webp']);
    assert.equal(mockR2._objects.has('products/prod_del_1/uuid-300w.webp'), false);
    assert.equal(mockR2._objects.has('products/prod_del_1/uuid-600w.webp'), false);
    assert.equal(mockR2._objects.has('products/prod_del_1/uuid-1200w.webp'), false);
    assert.equal(mockR2._objects.has('products/shared/keep-600w.webp'), true);
  });

  await test('13. REVIEW media supports reviews/ prefix, 900w optimization, and strict presign limits', async () => {
    const key = 'reviews/prod_abc/photo-900w.webp';
    assert.equal(extractR2ObjectKey(`https://pub-3d73b445faa4459caa1377a05db8c899.r2.dev/${key}`), key);
    assert.equal(resolvePublicMediaUrl(key, 'https://images.sidherbspharma.com'), `https://images.sidherbspharma.com/${key}`);

    const variants = await optimizeBufferToWebpVariants(validWebpBuffer, 'REVIEW');
    assert.equal(variants.length, 1);
    assert.equal(variants[0].variant, '900w');
    assert.equal(variants[0].mimeType, 'image/webp');

    const okPresign = PresignReviewMediaSchema.safeParse({
      productId: 'prod_abc',
      files: [{ variant: '900w', mimeType: 'image/webp', fileSize: 120000 }]
    });
    assert.equal(okPresign.success, true);

    const tooMany = PresignReviewMediaSchema.safeParse({
      productId: 'prod_abc',
      files: Array.from({ length: 6 }, () => ({ variant: '900w', mimeType: 'image/webp', fileSize: 1000 }))
    });
    assert.equal(tooMany.success, false);

    const badMime = PresignReviewMediaSchema.safeParse({
      productId: 'prod_abc',
      files: [{ variant: '900w', mimeType: 'image/svg+xml', fileSize: 512 }]
    });
    assert.equal(badMime.success, false);
  });

  await test('14. normalizeAndValidateReviewImages blocks SVG, cross-product keys, and >5 images while normalizing R2 URLs', async () => {
    const svc = new MediaService(createInMemoryMockR2());
    const normalized = await svc.normalizeAndValidateReviewImages('prod_123', [
      'https://pub-test.r2.dev/reviews/prod_123/img1-900w.webp',
      'reviews/prod_123/img2-900w.webp'
    ]);
    assert.deepEqual(normalized, ['reviews/prod_123/img1-900w.webp', 'reviews/prod_123/img2-900w.webp']);

    await assert.rejects(
      () => svc.normalizeAndValidateReviewImages('prod_123', ['https://pub-test.r2.dev/reviews/other_prod/img-900w.webp']),
      /does not belong to this product/i
    );
    await assert.rejects(
      () => svc.normalizeAndValidateReviewImages('prod_123', ['reviews/prod_123/xss.svg']),
      /Invalid or disallowed/i
    );
    await assert.rejects(
      () =>
        svc.normalizeAndValidateReviewImages(
          'prod_123',
          Array.from({ length: 6 }, (_, i) => `reviews/prod_123/${i}.webp`)
        ),
      /maximum of 5/i
    );
  });

  console.log('\n------------------------------------------------------');
  console.log(`TOTAL: ${passed + failed}, PASSED: ${passed}, FAILED: ${failed}`);
  console.log('------------------------------------------------------\n');

  await prisma.$disconnect().catch(() => {});
  process.exit(failed > 0 ? 1 : 0);
}

runTests();
