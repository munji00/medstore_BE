import { r2StorageService, storageService } from '../../infrastructure/storage/index.js';
import { mediaService } from '../../modules/media/media.service.js';
import { MediaResourceTypeValue } from '../../modules/media/media.types.js';

function folderToResourceType(folder: string): MediaResourceTypeValue {
  switch ((folder || 'products').toLowerCase()) {
    case 'combos':
      return 'COMBO';
    case 'categories':
      return 'CATEGORY';
    case 'banners':
      return 'BANNER';
    case 'brands':
      return 'BRAND';
    default:
      return 'PRODUCT';
  }
}

/**
 * Processes a base64 or raw data URI image, optimizes into WebP variants, and persists to R2 (or configured storage).
 * Returns the stored object key (e.g. products/{resourceId}/{uuid}-600w.webp) or original URL if not base64.
 */
export async function processImagePayload(
  dataOrUrl: string | undefined | null,
  prefix: string,
  folder: string = 'products',
  resourceIdOverride?: string
): Promise<string> {
  if (!dataOrUrl) return '/dummy-product.jpg';
  if (typeof dataOrUrl !== 'string') return '/dummy-product.jpg';
  if (!dataOrUrl.startsWith('data:image/') && !dataOrUrl.includes(';base64,')) {
    return dataOrUrl;
  }

  try {
    let base64Data = dataOrUrl;
    let mimeType = 'image/jpeg';
    if (dataOrUrl.includes(';base64,')) {
      const parts = dataOrUrl.split(';base64,');
      mimeType = parts[0].replace('data:', '') || 'image/jpeg';
      base64Data = parts[1];
    }

    const buffer = Buffer.from(base64Data, 'base64');

    if (r2StorageService.isConfigured()) {
      const resourceType = folderToResourceType(folder);
      const resourceId =
        (resourceIdOverride || prefix || `draft_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '') ||
        `draft_${Date.now()}`;
      const uploaded = await mediaService.uploadBufferAndCreateAssets({
        resourceType,
        resourceId,
        buffer,
        optimizeVariants: true
      });
      return uploaded.objectKey || '/dummy-product.jpg';
    }

    const ext = mimeType.split('/')[1] || 'jpg';
    const fileName = `${prefix}-${Date.now()}.${ext}`;
    return await storageService.uploadFile(buffer, fileName, mimeType, folder);
  } catch (err: any) {
    console.error(`Error saving image ${prefix} in ${folder}:`, err.message);
    return '/dummy-product.jpg';
  }
}
