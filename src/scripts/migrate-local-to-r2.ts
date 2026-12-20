import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { prisma } from '../infrastructure/database/prisma.js';
import {
  r2StorageService,
  resolveUploadsDir,
  R2StorageService
} from '../infrastructure/storage/index.js';
import { extractR2ObjectKey, toStoredMediaRef } from '../infrastructure/storage/media-url.js';
import { MediaService, mediaService } from '../modules/media/media.service.js';
import { MediaResourceTypeValue } from '../modules/media/media.types.js';

export interface MigrationOptions {
  dryRun?: boolean;
  retryFailed?: boolean;
  verifyOnly?: boolean;
  uploadsDir?: string;
  reportPath?: string;
  limit?: number;
}

export interface MigrationEntryResult {
  resourceType: MediaResourceTypeValue;
  resourceId: string;
  field: string;
  sourceRef: string;
  status: 'migrated' | 'dry_run' | 'skipped' | 'failed' | 'missing_local' | 'verified' | 'missing_r2';
  objectKey?: string;
  variantKeys?: string[];
  error?: string;
}

export interface MigrationReport {
  startedAt: string;
  finishedAt: string;
  dryRun: boolean;
  verifyOnly: boolean;
  retryFailed: boolean;
  uploadsDir: string;
  counts: {
    scannedRefs: number;
    migrated: number;
    dryRunPlanned: number;
    skippedAlreadyR2: number;
    missingLocalFiles: number;
    failures: number;
    orphanedLocalFiles: number;
    verifiedR2: number;
    missingR2Objects: number;
  };
  results: MigrationEntryResult[];
  failedRefs: Array<{
    resourceType: MediaResourceTypeValue;
    resourceId: string;
    field: string;
    sourceRef: string;
    error: string;
  }>;
  orphanedLocalFiles: string[];
}

export interface MigrationDeps {
  db?: any;
  r2?: R2StorageService;
  media?: MediaService;
}

function listFilesRecursively(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursively(full));
    } else if (entry.isFile() && !entry.name.startsWith('.')) {
      results.push(full);
    }
  }
  return results;
}

function resolveLocalFileFromRef(sourceRef: string, uploadsDir: string): string | null {
  if (!sourceRef || typeof sourceRef !== 'string') return null;
  const trimmed = sourceRef.trim();
  if (!trimmed || trimmed === '/dummy-product.jpg' || trimmed.startsWith('data:')) return null;

  let relPath = trimmed;
  if (/^https?:\/\//i.test(relPath)) {
    try {
      relPath = new URL(relPath).pathname;
    } catch {
      return null;
    }
  }

  if (relPath.startsWith('/uploads/')) {
    relPath = relPath.slice('/uploads/'.length);
  } else if (relPath.startsWith('uploads/')) {
    relPath = relPath.slice('uploads/'.length);
  } else if (relPath.startsWith('/')) {
    relPath = relPath.slice(1);
  }

  const candidateInUploads = path.resolve(uploadsDir, relPath);
  if (fs.existsSync(candidateInUploads) && fs.statSync(candidateInUploads).isFile()) {
    return candidateInUploads;
  }

  const parentPublic = path.resolve(uploadsDir, '..', relPath);
  if (fs.existsSync(parentPublic) && fs.statSync(parentPublic).isFile()) {
    return parentPublic;
  }

  return null;
}

function decodeBase64Payload(dataUrl: string): Buffer | null {
  try {
    const base64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    return Buffer.from(base64, 'base64');
  } catch {
    return null;
  }
}

export async function runLocalToR2Migration(
  options: MigrationOptions = {},
  deps: MigrationDeps = {}
): Promise<MigrationReport> {
  const db = deps.db ?? prisma;
  const r2 = deps.r2 ?? r2StorageService;
  const media = deps.media ?? mediaService;

  const dryRun = Boolean(options.dryRun);
  const verifyOnly = Boolean(options.verifyOnly);
  const retryFailed = Boolean(options.retryFailed);
  const uploadsDir = options.uploadsDir || resolveUploadsDir();
  const reportPath = options.reportPath || path.resolve(process.cwd(), 'logs/r2-migration-report.json');
  const startedAt = new Date().toISOString();

  if (!dryRun && !r2.isConfigured()) {
    throw new Error('R2 storage is not configured. Please check R2_* environment variables before running migration.');
  }

  const results: MigrationEntryResult[] = [];
  const failedRefs: MigrationReport['failedRefs'] = [];
  const referencedLocalPaths = new Set<string>();

  let retrySet: Set<string> | null = null;
  if (retryFailed && fs.existsSync(reportPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      const keys = (prev.failedRefs || []).map(
        (f: any) => `${f.resourceType}:${f.resourceId}:${f.field}:${f.sourceRef}`
      );
      retrySet = new Set(keys);
    } catch {
      retrySet = null;
    }
  }

  const shouldProcess = (
    resourceType: MediaResourceTypeValue,
    resourceId: string,
    field: string,
    sourceRef: string
  ) => {
    if (!retrySet) return true;
    return retrySet.has(`${resourceType}:${resourceId}:${field}:${sourceRef}`);
  };

  const migrateRef = async (
    resourceType: MediaResourceTypeValue,
    resourceId: string,
    field: string,
    sourceRef: string,
    isPrimary: boolean,
    sortOrder: number
  ): Promise<string> => {
    if (!sourceRef || sourceRef === '/dummy-product.jpg') {
      return sourceRef;
    }
    if (!shouldProcess(resourceType, resourceId, field, sourceRef)) {
      return sourceRef;
    }

    const existingR2Key = extractR2ObjectKey(sourceRef);
    if (existingR2Key) {
      if (verifyOnly) {
        const exists = await r2.exists(existingR2Key);
        results.push({
          resourceType,
          resourceId,
          field,
          sourceRef,
          objectKey: existingR2Key,
          status: exists ? 'verified' : 'missing_r2'
        });
      } else {
        results.push({
          resourceType,
          resourceId,
          field,
          sourceRef,
          objectKey: existingR2Key,
          status: 'skipped'
        });
      }
      return toStoredMediaRef(sourceRef);
    }

    if (verifyOnly) {
      results.push({
        resourceType,
        resourceId,
        field,
        sourceRef,
        status: 'missing_r2',
        error: 'Record still points to non-R2 source'
      });
      return sourceRef;
    }

    let buffer: Buffer | null = null;
    if (sourceRef.startsWith('data:image/') || sourceRef.includes(';base64,')) {
      buffer = decodeBase64Payload(sourceRef);
    } else {
      const localPath = resolveLocalFileFromRef(sourceRef, uploadsDir);
      if (localPath) {
        referencedLocalPaths.add(path.resolve(localPath));
        if (!dryRun) {
          buffer = await fs.promises.readFile(localPath);
        } else {
          results.push({
            resourceType,
            resourceId,
            field,
            sourceRef,
            status: 'dry_run',
            objectKey: `${resourceType.toLowerCase()}s/${resourceId}/<uuid>-600w.webp`
          });
          return sourceRef;
        }
      }
    }

    if (!buffer) {
      if (dryRun && (sourceRef.startsWith('data:image/') || sourceRef.includes(';base64,'))) {
        results.push({
          resourceType,
          resourceId,
          field,
          sourceRef: '[base64-payload]',
          status: 'dry_run'
        });
        return sourceRef;
      }

      results.push({
        resourceType,
        resourceId,
        field,
        sourceRef,
        status: 'missing_local',
        error: 'Local file not found on disk'
      });
      failedRefs.push({
        resourceType,
        resourceId,
        field,
        sourceRef,
        error: 'Local file not found on disk'
      });
      return sourceRef;
    }

    try {
      const uploaded = await media.uploadBufferAndCreateAssets({
        resourceType,
        resourceId,
        buffer,
        isPrimary,
        sortOrder,
        optimizeVariants: true
      });

      const primaryKey = uploaded.objectKey;
      const headOk = primaryKey ? await r2.exists(primaryKey) : false;
      if (!headOk) {
        throw new Error(`Post-upload verification failed for ${primaryKey}`);
      }

      results.push({
        resourceType,
        resourceId,
        field,
        sourceRef: sourceRef.startsWith('data:') ? '[base64-payload]' : sourceRef,
        status: 'migrated',
        objectKey: primaryKey,
        variantKeys: Object.values(uploaded.variantKeys || {})
      });
      return primaryKey;
    } catch (err: any) {
      const msg = err?.message || 'Upload failed';
      results.push({
        resourceType,
        resourceId,
        field,
        sourceRef: sourceRef.startsWith('data:') ? '[base64-payload]' : sourceRef,
        status: 'failed',
        error: msg
      });
      failedRefs.push({
        resourceType,
        resourceId,
        field,
        sourceRef: sourceRef.startsWith('data:') ? '[base64-payload]' : sourceRef,
        error: msg
      });
      return sourceRef;
    }
  };

  // 1. Products & ProductImages
  const products = await db.product.findMany({
    ...(options.limit ? { take: options.limit } : {}),
    include: { images: true }
  });
  for (const prod of products) {
    const newPrimary = await migrateRef('PRODUCT', prod.id, 'primaryImage', prod.primaryImage, true, 0);
    const newSecondary =
      prod.secondaryImage && prod.secondaryImage !== prod.primaryImage
        ? await migrateRef('PRODUCT', prod.id, 'secondaryImage', prod.secondaryImage, false, 1)
        : newPrimary;

    const newGallery: string[] = [];
    for (let i = 0; i < (prod.galleryImages || []).length; i++) {
      const g = prod.galleryImages[i];
      if (g === prod.primaryImage) {
        newGallery.push(newPrimary);
      } else if (g === prod.secondaryImage) {
        newGallery.push(newSecondary);
      } else {
        newGallery.push(await migrateRef('PRODUCT', prod.id, `galleryImages[${i}]`, g, false, i + 2));
      }
    }

    const newBottom: string[] = [];
    for (let i = 0; i < (prod.bottomImages || []).length; i++) {
      newBottom.push(await migrateRef('PRODUCT', prod.id, `bottomImages[${i}]`, prod.bottomImages[i], false, i + 10));
    }

    if (!dryRun && !verifyOnly) {
      const changed =
        newPrimary !== prod.primaryImage ||
        newSecondary !== prod.secondaryImage ||
        JSON.stringify(newGallery) !== JSON.stringify(prod.galleryImages) ||
        JSON.stringify(newBottom) !== JSON.stringify(prod.bottomImages);

      if (changed) {
        await db.product.update({
          where: { id: prod.id },
          data: {
            primaryImage: newPrimary,
            secondaryImage: newSecondary,
            galleryImages: newGallery,
            bottomImages: newBottom
          }
        });
      }
    }
  }

  // 2. Combos
  const combos = await db.productCombo.findMany({ ...(options.limit ? { take: options.limit } : {}) });
  for (const combo of combos) {
    if (!combo.image) continue;
    const migrated = await migrateRef('COMBO', combo.id, 'image', combo.image, true, 0);
    if (!dryRun && !verifyOnly && migrated !== combo.image) {
      await db.productCombo.update({ where: { id: combo.id }, data: { image: migrated } });
    }
  }

  // 3. Categories
  const categories = await db.category.findMany({ ...(options.limit ? { take: options.limit } : {}) });
  for (const cat of categories) {
    if (!cat.imageUrl) continue;
    const migrated = await migrateRef('CATEGORY', cat.id, 'imageUrl', cat.imageUrl, true, 0);
    if (!dryRun && !verifyOnly && migrated !== cat.imageUrl) {
      await db.category.update({ where: { id: cat.id }, data: { imageUrl: migrated } });
    }
  }

  // 4. Banners
  const banners = await db.banner.findMany({ ...(options.limit ? { take: options.limit } : {}) });
  for (const banner of banners) {
    if (!banner.imageUrl) continue;
    const migrated = await migrateRef('BANNER', banner.id, 'imageUrl', banner.imageUrl, true, 0);
    if (!dryRun && !verifyOnly && migrated !== banner.imageUrl) {
      await db.banner.update({ where: { id: banner.id }, data: { imageUrl: migrated } });
    }
  }

  // 5. Brands
  const brands = await db.brand.findMany({ ...(options.limit ? { take: options.limit } : {}) });
  for (const brand of brands) {
    if (!brand.imageUrl) continue;
    const migrated = await migrateRef('BRAND', brand.id, 'imageUrl', brand.imageUrl, true, 0);
    if (!dryRun && !verifyOnly && migrated !== brand.imageUrl) {
      await db.brand.update({ where: { id: brand.id }, data: { imageUrl: migrated } });
    }
  }

  // Scan local disk for orphaned unreferenced files (without deleting anything!)
  const allDiskFiles = listFilesRecursively(uploadsDir);
  const orphanedLocalFiles = allDiskFiles
    .filter((f) => !referencedLocalPaths.has(path.resolve(f)))
    .map((f) => path.relative(uploadsDir, f));

  const finishedAt = new Date().toISOString();
  const report: MigrationReport = {
    startedAt,
    finishedAt,
    dryRun,
    verifyOnly,
    retryFailed,
    uploadsDir,
    counts: {
      scannedRefs: results.length,
      migrated: results.filter((r) => r.status === 'migrated').length,
      dryRunPlanned: results.filter((r) => r.status === 'dry_run').length,
      skippedAlreadyR2: results.filter((r) => r.status === 'skipped').length,
      missingLocalFiles: results.filter((r) => r.status === 'missing_local').length,
      failures: results.filter((r) => r.status === 'failed').length,
      orphanedLocalFiles: orphanedLocalFiles.length,
      verifiedR2: results.filter((r) => r.status === 'verified').length,
      missingR2Objects: results.filter((r) => r.status === 'missing_r2').length
    },
    results,
    failedRefs,
    orphanedLocalFiles
  };

  try {
    const dir = path.dirname(reportPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
  } catch {
    // Non-fatal in test mode
  }

  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const retryFailed = args.has('--retry-failed');
  const verifyOnly = args.has('--verify-only');

  console.log('=====================================================');
  console.log(' SidHerb\'s Local-to-Cloudflare-R2 Image Migration');
  console.log(` Mode: ${verifyOnly ? 'VERIFY ONLY' : dryRun ? 'DRY RUN (no uploads/DB writes)' : 'LIVE MIGRATION'}${retryFailed ? ' + RETRY FAILED' : ''}`);
  console.log(' Original local assets are NEVER deleted.');
  console.log('=====================================================');

  runLocalToR2Migration({ dryRun, retryFailed, verifyOnly })
    .then(async (report) => {
      console.log('Migration Summary:', JSON.stringify(report.counts, null, 2));
      console.log(`Detailed report saved to logs/r2-migration-report.json`);
      await prisma.$disconnect();
      process.exit(report.counts.failures > 0 || report.counts.missingR2Objects > 0 ? 1 : 0);
    })
    .catch(async (err) => {
      console.error('Migration failed:', err.message);
      await prisma.$disconnect();
      process.exit(1);
    });
}
