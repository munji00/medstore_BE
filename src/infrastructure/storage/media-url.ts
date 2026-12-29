import { ENV } from '../../config/env.js';

const R2_FOLDER_PREFIXES = ['products/', 'combos/', 'categories/', 'banners/', 'brands/', 'reviews/'] as const;

export function isR2ObjectKey(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  const clean = value.trim().replace(/^\/+/, '');
  return R2_FOLDER_PREFIXES.some((prefix) => clean.startsWith(prefix));
}

export function extractR2ObjectKey(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '/dummy-product.jpg' || trimmed.startsWith('data:')) {
    return null;
  }

  if (ENV.R2_PUBLIC_BASE_URL && trimmed.startsWith(`${ENV.R2_PUBLIC_BASE_URL}/`)) {
    const stripped = trimmed.slice(ENV.R2_PUBLIC_BASE_URL.length + 1).split('?')[0];
    return isR2ObjectKey(stripped) ? stripped : null;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const pathNoSlash = parsed.pathname.replace(/^\/+/, '');
      if (isR2ObjectKey(pathNoSlash)) {
        return pathNoSlash;
      }
    } catch {
      return null;
    }
    return null;
  }

  const noSlash = trimmed.replace(/^\/+/, '').split('?')[0];
  return isR2ObjectKey(noSlash) ? noSlash : null;
}

export function toStoredMediaRef(value?: string | null): string {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const objectKey = extractR2ObjectKey(trimmed);
  if (objectKey) {
    return objectKey;
  }
  return trimmed;
}

export function resolvePublicMediaUrl(keyOrUrl?: string | null, baseUrlOverride?: string): string {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return '/dummy-product.jpg';
  const trimmed = keyOrUrl.trim();
  if (!trimmed) return '/dummy-product.jpg';
  if (trimmed === '/dummy-product.jpg' || trimmed.startsWith('data:')) {
    return trimmed;
  }

  const base = (baseUrlOverride ?? ENV.R2_PUBLIC_BASE_URL).trim().replace(/\/+$/, '');
  const key = extractR2ObjectKey(trimmed);

  if (key) {
    return base ? `${base}/${key}` : `/${key}`;
  }

  return trimmed;
}

export function resolveResponsiveSrcSet(
  variants: Array<{ variant?: string | null; objectKey?: string | null; width?: number | null }>,
  baseUrlOverride?: string
): string | undefined {
  const entries: string[] = [];
  const seenWidths = new Set<number>();

  for (const item of variants) {
    if (!item?.objectKey || !item.width || item.width <= 0) continue;
    if (seenWidths.has(item.width)) continue;
    seenWidths.add(item.width);
    entries.push(`${resolvePublicMediaUrl(item.objectKey, baseUrlOverride)} ${item.width}w`);
  }

  return entries.length > 0 ? entries.join(', ') : undefined;
}
