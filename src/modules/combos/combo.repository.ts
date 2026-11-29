import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { ProductComboDto, ComboFilter } from './combo.types.js';
import { processImagePayload } from '../../common/utils/image-processor.js';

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

      return await prisma.productCombo.findMany({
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
    } catch (e: any) {
      console.error('Error in ComboRepository.findAll:', e.message);
      return [];
    }
  }

  async findById(id: string) {
    try {
      return await prisma.productCombo.findUnique({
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
    } catch (e: any) {
      console.error('Error in ComboRepository.findById:', e.message);
      return null;
    }
  }

  async create(data: ProductComboDto) {
    const id = data.id || `combo_${Date.now()}`;
    let comboImage = data.image || null;
    if (comboImage && (comboImage.startsWith('data:image/') || comboImage.includes(';base64,'))) {
      comboImage = await processImagePayload(comboImage, `combo-${data.productId}`, 'combos');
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

    this.syncProductCombosInStore(data.productId);
    return combo;
  }

  async update(id: string, data: Partial<ProductComboDto>) {
    const updateData: any = {};
    if (data.productId !== undefined) updateData.productId = data.productId;
    if (data.name !== undefined) updateData.name = data.name;
    if (data.quantity !== undefined) updateData.quantity = Math.max(1, Number(data.quantity));
    if (data.price !== undefined) updateData.price = Math.round(Number(data.price));
    if (data.mrp !== undefined) updateData.mrp = data.mrp ? Math.round(Number(data.mrp)) : null;
    if (data.image !== undefined) {
      let comboImage = data.image || null;
      if (comboImage && (comboImage.startsWith('data:image/') || comboImage.includes(';base64,'))) {
        comboImage = await processImagePayload(comboImage, `combo-${id}`, 'combos');
      }
      updateData.image = comboImage;
    }
    if (data.badge !== undefined) updateData.badge = data.badge || null;
    if (data.sortOrder !== undefined) updateData.sortOrder = Number(data.sortOrder);
    if (data.isActive !== undefined) updateData.isActive = !!data.isActive;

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

    this.syncProductCombosInStore(combo.productId);
    return combo;
  }

  async delete(id: string) {
    const existing = await prisma.productCombo.findUnique({ where: { id } });
    if (!existing) return null;

    const deleted = await prisma.productCombo.delete({ where: { id } });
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
