import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { ProductComboDto, ComboFilter } from './combo.types.js';
import { processImagePayload } from '../../common/utils/image-processor.js';
import {
  extractR2ObjectKey,
  resolvePublicMediaUrl,
  resolveResponsiveSrcSet,
  toStoredMediaRef
} from '../../infrastructure/storage/media-url.js';
import { mediaService } from '../media/media.service.js';

function mapComboUrls(combo: any, assets: any[] = []) {
  if (!combo) return combo;
  const srcSet = resolveResponsiveSrcSet(assets);
  return {
    ...combo,
    imageKey: extractR2ObjectKey(combo.image),
    image: combo.image ? resolvePublicMediaUrl(combo.image) : null,
    ...(srcSet ? { srcSet } : {}),
    ...(combo.product
      ? {
          product: {
            ...combo.product,
            primaryImage: resolvePublicMediaUrl(combo.product.primaryImage)
          }
        }
      : {})
  };
}

export class ComboRepository {
  async findAll(filter: ComboFilter = {}) {
    try {
      const where: any = {};
      if (filter.productId) {
        where.productId = filter.productId;
      }
      if (filter.isActive !== undefined) {
        where.isActive = filter.isActive;
      }
      if (filter.search) {
        where.OR = [
          { name: { contains: filter.search, mode: 'insensitive' } },
          { product: { name: { contains: filter.search, mode: 'insensitive' } } }
        ];
      }

      const rows = await prisma.productCombo.findMany({
        where,
        include: {
          product: {
            select: {
              id: true,
              name: true,
              slug: true,
              sku: true,
              price: true,
              mrp: true,
              primaryImage: true
            }
          }
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
      });
      const comboIdsWithImages = rows
        .filter((r) => Boolean(extractR2ObjectKey(r.image)))
        .map((r) => r.id);
      const assets = comboIdsWithImages.length
        ? await prisma.mediaAsset
            .findMany({
              where: { resourceType: 'COMBO', resourceId: { in: comboIdsWithImages }, status: 'VERIFIED', deletedAt: null }
            })
            .catch(() => [])
        : [];
      const byCombo = new Map<string, any[]>();
      for (const a of assets) {
        const list = byCombo.get(a.resourceId) || [];
        list.push(a);
        byCombo.set(a.resourceId, list);
      }
      return rows.map((r) => mapComboUrls(r, byCombo.get(r.id) || []));
    } catch (e: any) {
      console.error('Error in ComboRepository.findAll:', e.message);
      return [];
    }
  }

  async findById(id: string) {
    try {
      const found = await prisma.productCombo.findUnique({
        where: { id },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              slug: true,
              sku: true,
              price: true,
              mrp: true,
              primaryImage: true
            }
          }
        }
      });
      if (!found) return null;
      const assets = await prisma.mediaAsset
        .findMany({ where: { resourceType: 'COMBO', resourceId: id, status: 'VERIFIED', deletedAt: null } })
        .catch(() => []);
      return mapComboUrls(found, assets);
    } catch (e: any) {
      console.error('Error in ComboRepository.findById:', e.message);
      return null;
    }
  }

  async create(data: ProductComboDto) {
    const id = data.id || `combo_${Date.now()}`;
    let comboImage = data.image ? toStoredMediaRef(data.image) : null;
    if (comboImage && (comboImage.startsWith('data:image/') || comboImage.includes(';base64,'))) {
      comboImage = await processImagePayload(comboImage, `combo-${data.productId}`, 'combos', id);
    }

    const combo = await prisma.productCombo.create({
      data: {
        id,
        productId: data.productId,
        name: data.name,
        quantity: Math.max(1, Number(data.quantity) || 2),
        price: Math.round(Number(data.price) || 100),
        mrp: data.mrp ? Math.round(Number(data.mrp)) : null,
        image: comboImage,
        badge: data.badge || null,
        sortOrder: Number(data.sortOrder) || 0,
        isActive: data.isActive !== false
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            sku: true,
            price: true,
            mrp: true,
            primaryImage: true
          }
        }
      }
    });

    if (comboImage) {
      await mediaService.linkVerifiedAssetsToResource('COMBO', combo.id, [comboImage]).catch(() => {});
    }

    this.syncProductCombosInStore(data.productId);
    return mapComboUrls(combo);
  }

  async update(id: string, data: Partial<ProductComboDto>) {
    const existingCombo = await prisma.productCombo.findUnique({ where: { id } });
    const updateData: any = {};
    if (data.productId !== undefined) updateData.productId = data.productId;
    if (data.name !== undefined) updateData.name = data.name;
    if (data.quantity !== undefined) updateData.quantity = Math.max(1, Number(data.quantity));
    if (data.price !== undefined) updateData.price = Math.round(Number(data.price));
    if (data.mrp !== undefined) updateData.mrp = data.mrp ? Math.round(Number(data.mrp)) : null;
    if (data.image !== undefined) {
      let comboImage = data.image ? toStoredMediaRef(data.image) : null;
      if (comboImage && (comboImage.startsWith('data:image/') || comboImage.includes(';base64,'))) {
        comboImage = await processImagePayload(comboImage, `combo-${id}`, 'combos', id);
      }
      updateData.image = comboImage;
    }
    if (data.badge !== undefined) updateData.badge = data.badge || null;
    if (data.sortOrder !== undefined) updateData.sortOrder = Number(data.sortOrder);
    if (data.isActive !== undefined) updateData.isActive = !!data.isActive;

    const oldImageKey =
      updateData.image !== undefined && existingCombo?.image && existingCombo.image !== updateData.image
        ? existingCombo.image
        : null;

    const combo = await prisma.productCombo.update({
      where: { id },
      data: updateData,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            sku: true,
            price: true,
            mrp: true,
            primaryImage: true
          }
        }
      }
    });

    if (combo.image) {
      await mediaService.linkVerifiedAssetsToResource('COMBO', combo.id, [combo.image]).catch(() => {});
    }
    if (oldImageKey) {
      await mediaService
        .replaceObjectKeysForResource('COMBO', combo.id, [oldImageKey], 'combo_image_replaced')
        .catch(() => {});
    }

    this.syncProductCombosInStore(combo.productId);
    return mapComboUrls(combo);
  }

  async delete(id: string) {
    const existing = await prisma.productCombo.findUnique({
      where: { id },
      include: { mediaAssets: { where: { deletedAt: null } } }
    });
    if (!existing) return null;

    const keys = [existing.image, ...existing.mediaAssets.map((m) => m.objectKey)].filter(
      (v): v is string => Boolean(v)
    );
    const mediaSnapshot = await mediaService
      .collectDeletionSnapshot([{ resourceType: 'COMBO', resourceId: id }], keys)
      .catch(() => ({ assetIds: [], objectKeys: keys, localUrls: [] }));

    const deleted = await prisma.productCombo.delete({ where: { id } });
    await mediaService.finalizeDeletionSnapshot(mediaSnapshot, 'combo_deleted').catch(() => {});
    this.syncProductCombosInStore(existing.productId);
    return deleted;
  }

  private async syncProductCombosInStore(productId: string) {
    try {
      const activeCombos = await prisma.productCombo.findMany({
        where: { productId, isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { quantity: 'asc' }]
      });
      const prod = store.products.find(p => p.id === productId);
      if (prod) {
        (prod as any).combos = activeCombos;
      }
    } catch {
      // ignore
    }
  }
}
