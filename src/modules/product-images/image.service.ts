import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { resolvePublicMediaUrl } from '../../infrastructure/storage/media-url.js';
import { buildVariantsSummary } from '../media/media.service.js';

export class ImageService {
  async getImagesForProduct(productId: string) {
    try {
      const product = await prisma.product.findFirst({
        where: { OR: [{ id: productId }, { slug: productId }] },
        include: {
          images: { orderBy: { sortOrder: 'asc' } },
          mediaAssets: {
            where: { status: 'VERIFIED', deletedAt: null },
            orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }]
          }
        }
      });
      if (product) {
        if (product.mediaAssets && product.mediaAssets.length > 0) {
          const groups = buildVariantsSummary(product.mediaAssets);
          return groups.map((g, idx) => ({
            id: g.groupId,
            productId: product.id,
            objectKey: g.objectKey,
            url: g.publicUrl,
            srcSet: g.srcSet,
            variants: g.variants,
            isPrimary: g.isPrimary,
            altText: g.altText || `${product.name} view ${idx + 1}`,
            sortOrder: g.sortOrder ?? idx
          }));
        }
        return (product.images || []).map((img, idx) => ({
          id: img.id,
          productId: product.id,
          objectKey: img.objectKey || undefined,
          url: resolvePublicMediaUrl(img.url),
          isPrimary: img.isPrimary || idx === 0,
          altText: img.altText || `${product.name} view ${idx + 1}`,
          sortOrder: img.sortOrder
        }));
      }
    } catch {}

    const product = store.products.find((p) => p.id === productId || p.slug === productId);
    if (!product) return [];

    return product.galleryImages.map((url, idx) => ({
      id: `img_${productId}_${idx}`,
      productId: product.id,
      url: resolvePublicMediaUrl(url),
      altText: `${product.name} view ${idx + 1}`,
      sortOrder: idx
    }));
  }
}
