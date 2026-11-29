import { storageService } from '../../infrastructure/storage/index.js';

/**
 * Processes a base64 or raw data URI image and persists it to the designated category folder.
 * If dataOrUrl is already a URL or path, it returns it unchanged.
 */
export async function processImagePayload(
  dataOrUrl: string | undefined | null,
  prefix: string,
  folder: string = 'products'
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
    const ext = mimeType.split('/')[1] || 'jpg';
    const buffer = Buffer.from(base64Data, 'base64');
    const fileName = `${prefix}-${Date.now()}.${ext}`;
    return await storageService.uploadFile(buffer, fileName, mimeType, folder);
  } catch (err: any) {
    console.error(`Error saving image ${prefix} in ${folder}:`, err.message);
    return '/dummy-product.jpg';
  }
}
