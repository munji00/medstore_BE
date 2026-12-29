import sharp from 'sharp';
import { ENV } from '../../config/env.js';

export type SupportedImageMime = 'image/webp' | 'image/jpeg' | 'image/png' | 'image/avif';
export type SupportedImageFormat = 'webp' | 'jpeg' | 'png' | 'avif';

export interface DetectedImageSignature {
  valid: boolean;
  mimeType?: SupportedImageMime;
  format?: SupportedImageFormat;
  reason?: string;
}

export interface InspectedImageMetadata extends DetectedImageSignature {
  width?: number;
  height?: number;
  fileSize: number;
}

export interface OptimizedVariantOutput {
  variant: string;
  buffer: Buffer;
  mimeType: SupportedImageMime;
  format: SupportedImageFormat;
  width: number;
  height: number;
  fileSize: number;
}

export const ALLOWED_IMAGE_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/webp',
  'image/jpeg',
  'image/png',
  'image/avif'
]);

export const MIME_TO_EXTENSION: Record<SupportedImageMime, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/avif': 'avif'
};

export const FORMAT_TO_MIME: Record<SupportedImageFormat, SupportedImageMime> = {
  webp: 'image/webp',
  jpeg: 'image/jpeg',
  png: 'image/png',
  avif: 'image/avif'
};

export function detectImageSignature(buffer: Buffer): DetectedImageSignature {
  if (!buffer || buffer.length < 12) {
    return { valid: false, reason: 'File is empty or too small to be a valid image' };
  }

  // Reject SVG / XML / HTML payloads explicitly
  const headText = buffer.subarray(0, Math.min(buffer.length, 256)).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.includes('<script')
  ) {
    return { valid: false, reason: 'SVG and markup/script files are rejected by security policy' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { valid: true, mimeType: 'image/png', format: 'png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mimeType: 'image/jpeg', format: 'jpeg' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { valid: true, mimeType: 'image/webp', format: 'webp' };
  }

  // AVIF / HEIF ISOBMFF: ....ftypavif | ftypavis
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brandWindow = buffer.subarray(8, Math.min(buffer.length, 32)).toString('ascii');
    if (brandWindow.includes('avif') || brandWindow.includes('avis')) {
      return { valid: true, mimeType: 'image/avif', format: 'avif' };
    }
  }

  return { valid: false, reason: 'Unsupported or corrupted image signature' };
}

export async function inspectImageBuffer(buffer: Buffer): Promise<InspectedImageMetadata> {
  const sig = detectImageSignature(buffer);
  if (!sig.valid) {
    return { ...sig, fileSize: buffer?.length || 0 };
  }

  try {
    const meta = await sharp(buffer, { failOn: 'truncated' }).metadata();
    const sharpFormat = String(meta.format || '') === 'jpg' ? 'jpeg' : meta.format;
    if (!sharpFormat || !['webp', 'jpeg', 'png', 'avif'].includes(sharpFormat)) {
      return { valid: false, fileSize: buffer.length, reason: `Unsupported decoded format: ${meta.format}` };
    }

    const format = sharpFormat as SupportedImageFormat;
    return {
      valid: true,
      format,
      mimeType: FORMAT_TO_MIME[format],
      width: meta.width,
      height: meta.height,
      fileSize: buffer.length
    };
  } catch (err: any) {
    return {
      valid: false,
      fileSize: buffer.length,
      reason: `Failed to decode image structure: ${err?.message || 'invalid image'}`
    };
  }
}

export function parseHeaderDimensions(
  buffer: Buffer,
  format: SupportedImageFormat
): { width?: number; height?: number } {
  try {
    if (format === 'png' && buffer.length >= 24) {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    }
    if (format === 'webp' && buffer.length >= 30) {
      const chunk = buffer.subarray(12, 16).toString('ascii');
      if (chunk === 'VP8X') {
        const w = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
        const h = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
        return { width: w, height: h };
      }
      if (chunk === 'VP8 ' && buffer.length >= 30) {
        return {
          width: buffer.readUInt16LE(26) & 0x3fff,
          height: buffer.readUInt16LE(28) & 0x3fff
        };
      }
      if (chunk === 'VP8L' && buffer.length >= 25) {
        const bits = buffer.readUInt32LE(21);
        return {
          width: (bits & 0x3fff) + 1,
          height: ((bits >> 14) & 0x3fff) + 1
        };
      }
    }
    if (format === 'jpeg') {
      let i = 2;
      while (i + 9 < buffer.length) {
        if (buffer[i] !== 0xff) break;
        const marker = buffer[i + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          return {
            height: buffer.readUInt16BE(i + 5),
            width: buffer.readUInt16BE(i + 7)
          };
        }
        const segLen = buffer.readUInt16BE(i + 2);
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
  } catch {}
  return {};
}

export async function inspectImagePrefix(
  prefixBuffer: Buffer,
  totalLength: number
): Promise<InspectedImageMetadata> {
  if (prefixBuffer.length >= totalLength) {
    return inspectImageBuffer(prefixBuffer);
  }

  const sig = detectImageSignature(prefixBuffer);
  if (!sig.valid || !sig.format || !sig.mimeType) {
    return { ...sig, fileSize: totalLength };
  }

  const dims = parseHeaderDimensions(prefixBuffer, sig.format);
  return {
    valid: true,
    format: sig.format,
    mimeType: sig.mimeType,
    width: dims.width,
    height: dims.height,
    fileSize: totalLength
  };
}

export function getTargetWidthsForResource(
  resourceType: 'PRODUCT' | 'COMBO' | 'CATEGORY' | 'BANNER' | 'BRAND' | 'REVIEW'
): Array<{ name: string; width: number; quality: number }> {
  switch (resourceType) {
    case 'PRODUCT':
    case 'COMBO':
      return [
        { name: '300w', width: 300, quality: 80 },
        { name: '600w', width: 600, quality: 82 },
        { name: '1200w', width: 1200, quality: 84 }
      ];
    case 'CATEGORY':
    case 'BRAND':
      return [
        { name: '300w', width: 300, quality: 82 },
        { name: '600w', width: 600, quality: 84 }
      ];
    case 'BANNER':
      return [
        { name: 'mobile', width: 768, quality: 82 },
        { name: 'desktop', width: 1440, quality: 84 }
      ];
    case 'REVIEW':
      return [
        { name: '900w', width: 900, quality: 82 }
      ];
  }
}

export function getMaxBytesForResource(
  resourceType: 'PRODUCT' | 'COMBO' | 'CATEGORY' | 'BANNER' | 'BRAND' | 'REVIEW'
): number {
  switch (resourceType) {
    case 'PRODUCT':
      return ENV.MEDIA_MAX_PRODUCT_BYTES;
    case 'COMBO':
      return ENV.MEDIA_MAX_COMBO_BYTES;
    case 'CATEGORY':
      return ENV.MEDIA_MAX_CATEGORY_BYTES;
    case 'BANNER':
      return ENV.MEDIA_MAX_BANNER_BYTES;
    case 'BRAND':
      return ENV.MEDIA_MAX_BRAND_BYTES;
    case 'REVIEW':
      return ENV.MEDIA_MAX_REVIEW_BYTES;
  }
}

/**
 * Generates deduplicated WebP variants using Sharp without upscaling.
 * Preserves aspect ratio and alpha transparency.
 */
export async function optimizeBufferToWebpVariants(
  inputBuffer: Buffer,
  resourceType: 'PRODUCT' | 'COMBO' | 'CATEGORY' | 'BANNER' | 'BRAND' | 'REVIEW'
): Promise<OptimizedVariantOutput[]> {
  const inspected = await inspectImageBuffer(inputBuffer);
  if (!inspected.valid) {
    throw new Error(inspected.reason || 'Invalid image file');
  }

  const naturalWidth = inspected.width || 1200;
  const targets = getTargetWidthsForResource(resourceType);
  const outputs: OptimizedVariantOutput[] = [];
  const emittedWidths = new Set<number>();

  for (const target of targets) {
    const effectiveWidth = Math.min(naturalWidth, target.width);
    if (emittedWidths.has(effectiveWidth) && outputs.length > 0) {
      continue;
    }

    const { data, info } = await sharp(inputBuffer)
      .rotate()
      .resize({
        width: effectiveWidth,
        withoutEnlargement: true,
        fit: 'inside'
      })
      .webp({
        quality: target.quality,
        alphaQuality: 90,
        effort: 4
      })
      .toBuffer({ resolveWithObject: true });

    emittedWidths.add(info.width);
    outputs.push({
      variant: target.name,
      buffer: data,
      mimeType: 'image/webp',
      format: 'webp',
      width: info.width,
      height: info.height,
      fileSize: info.size
    });
  }

  return outputs;
}
