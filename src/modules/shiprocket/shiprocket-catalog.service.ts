import crypto from 'crypto';
import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { ENV } from '../../config/env.js';
import { logger } from '../../observability/logger.js';
import { shiprocketClient } from './shiprocket.client.js';
import { extractR2ObjectKey, resolvePublicMediaUrl } from '../../infrastructure/storage/media-url.js';
import {
  ShiprocketCatalogCollection,
  ShiprocketCatalogProduct,
  ShiprocketCatalogVariant
} from './shiprocket.types.js';

/**
 * Generates a positive, JSON-safe 12-digit long integer from a namespace + entity ID.
 * Persisted into PostgreSQL BIGINT columns on first use so Shiprocket IDs stay immutable.
 */
export function deriveNumericCatalogId(namespace: string, entityId: string): number {
  const hashHex = crypto.createHash('sha256').update(`${namespace}:${entityId}`).digest('hex').slice(0, 12);
  const raw = parseInt(hashHex, 16);
  // Bounded to 12-digit safe integer range [100_000_000_000, 999_999_999_999]
  return 100_000_000_000 + (raw % 899_999_999_999);
}

export function toAbsoluteAssetUrl(url?: string | null): string {
  if (!url || typeof url !== 'string' || url.startsWith('data:')) {
    return `${ENV.PUBLIC_ASSET_BASE_URL}/dummy-product.jpg`;
  }
  const r2Key = extractR2ObjectKey(url);
  if (r2Key) {
    const resolved = resolvePublicMediaUrl(r2Key);
    if (/^https?:\/\//i.test(resolved)) {
      return resolved;
    }
  }
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  return `${ENV.PUBLIC_ASSET_BASE_URL}/${url.replace(/^\/+/, '')}`;
}

export function parseGramsFromPackSize(packSize?: string | null): { grams: number; weight: number; weightUnit: string } {
  if (packSize) {
    const mlMatch = packSize.match(/(\d+(?:\.\d+)?)\s*(ml|l|g|gm|gms|gram|grams|kg)/i);
    if (mlMatch) {
      const val = parseFloat(mlMatch[1]);
      const unit = mlMatch[2].toLowerCase();
      if (unit === 'kg' || unit === 'l') {
        return { grams: Math.round(val * 1000), weight: val, weightUnit: unit };
      }
      if (unit === 'ml') {
        return { grams: Math.round(val), weight: val, weightUnit: 'ml' };
      }
      return { grams: Math.round(val), weight: val, weightUnit: 'g' };
    }
  }
  return { grams: 250, weight: 0.25, weightUnit: 'kg' };
}

export interface ResolvedCatalogVariant {
  numericVariantId: number;
  product: any;
  combo?: any;
  variant?: any;
  title: string;
  price: number;
  mrp: number;
  sku: string;
  imageUrl: string;
  stock: number;
}

export class ShiprocketCatalogService {
  /**
   * Ensures a Category has a persisted unique long-integer shiprocketCollectionId.
   */
  public async ensureCollectionNumericId(category: any): Promise<number> {
    if (category.shiprocketCollectionId) {
      return Number(category.shiprocketCollectionId);
    }
    const numericId = deriveNumericCatalogId('collection', category.id);
    category.shiprocketCollectionId = BigInt(numericId);

    try {
      await prisma.category.update({
        where: { id: category.id },
        data: { shiprocketCollectionId: BigInt(numericId) }
      });
    } catch {
      // Safe fallback when running without live DB or un-migrated local store
    }
    return numericId;
  }

  /**
   * Ensures Product + its Variants + its Combos all have persisted unique long-integer IDs.
   */
  public async ensureProductNumericIds(product: any): Promise<{
    shiprocketProductId: number;
    shiprocketDefaultVariantId: number;
  }> {
    let productNumId = product.shiprocketProductId ? Number(product.shiprocketProductId) : 0;
    let defaultVariantNumId = product.shiprocketDefaultVariantId ? Number(product.shiprocketDefaultVariantId) : 0;
    let needsUpdate = false;

    if (!productNumId) {
      productNumId = deriveNumericCatalogId('product', product.id);
      product.shiprocketProductId = BigInt(productNumId);
      needsUpdate = true;
    }

    if (!defaultVariantNumId) {
      defaultVariantNumId = deriveNumericCatalogId('default-variant', product.id);
      product.shiprocketDefaultVariantId = BigInt(defaultVariantNumId);
      needsUpdate = true;
    }

    if (needsUpdate) {
      try {
        await prisma.product.update({
          where: { id: product.id },
          data: {
            shiprocketProductId: BigInt(productNumId),
            shiprocketDefaultVariantId: BigInt(defaultVariantNumId)
          }
        });
      } catch {
        // Fallback when DB is offline
      }
    }

    if (Array.isArray(product.variants)) {
      for (const variant of product.variants) {
        if (!variant.shiprocketVariantId) {
          const vNumId = deriveNumericCatalogId('variant', variant.id);
          variant.shiprocketVariantId = BigInt(vNumId);
          try {
            await prisma.productVariant.update({
              where: { id: variant.id },
              data: { shiprocketVariantId: BigInt(vNumId) }
            });
          } catch {}
        }
      }
    }

    if (Array.isArray(product.combos)) {
      for (const combo of product.combos) {
        if (!combo.shiprocketVariantId) {
          const cNumId = deriveNumericCatalogId('combo', combo.id);
          combo.shiprocketVariantId = BigInt(cNumId);
          try {
            await prisma.productCombo.update({
              where: { id: combo.id },
              data: { shiprocketVariantId: BigInt(cNumId) }
            });
          } catch {}
        }
      }
    }

    return { shiprocketProductId: productNumId, shiprocketDefaultVariantId: defaultVariantNumId };
  }

  /**
   * Formats an internal Product (with variants & combos) into exact Shiprocket catalog format.
   * Guarantees >= 1 variant with unique long-integer IDs.
   */
  public async toShiprocketProduct(product: any): Promise<ShiprocketCatalogProduct> {
    const { shiprocketProductId, shiprocketDefaultVariantId } = await this.ensureProductNumericIds(product);

    const createdAt = product.createdAt ? new Date(product.createdAt).toISOString() : new Date().toISOString();
    const updatedAt = product.updatedAt ? new Date(product.updatedAt).toISOString() : createdAt;
    const primaryImageSrc = toAbsoluteAssetUrl(product.primaryImage);
    const { grams, weight, weightUnit } = parseGramsFromPackSize(product.packSize);

    const variants: ShiprocketCatalogVariant[] = [];
    const packOptionValues: string[] = [];

    // 1. Explicit ProductVariant rows if defined
    if (Array.isArray(product.variants) && product.variants.length > 0) {
      for (const v of product.variants) {
        const vId = Number(v.shiprocketVariantId || deriveNumericCatalogId('variant', v.id));
        const vTitle = v.name || v.packSize || 'Standard Pack';
        packOptionValues.push(vTitle);
        variants.push({
          id: vId,
          title: vTitle,
          price: Number(v.price).toFixed(2),
          compare_at_price: Number(v.mrp || v.price).toFixed(2),
          sku: v.sku || `${product.sku}-${v.id.slice(-4)}`,
          quantity: Math.max(0, Number(v.stock ?? product.stock ?? 0)),
          created_at: createdAt,
          updated_at: updatedAt,
          taxable: true,
          grams,
          weight,
          weight_unit: weightUnit,
          image: { src: primaryImageSrc },
          option_values: { Pack: vTitle }
        });
      }
    } else {
      // Default single-unit variant (required because Shiprocket requires >= 1 variant per product)
      const defaultTitle = product.packSize ? `Pack of 1 (${product.packSize})` : 'Pack of 1';
      packOptionValues.push(defaultTitle);
      variants.push({
        id: shiprocketDefaultVariantId,
        title: defaultTitle,
        price: Number(product.price).toFixed(2),
        compare_at_price: Number(product.mrp || product.price).toFixed(2),
        sku: product.sku || `SKU-${shiprocketProductId}`,
        quantity: Math.max(0, Number(product.stock ?? 0)),
        created_at: createdAt,
        updated_at: updatedAt,
        taxable: true,
        grams,
        weight,
        weight_unit: weightUnit,
        image: { src: primaryImageSrc },
        option_values: { Pack: defaultTitle }
      });
    }

    // 2. Active Admin-configured Combos exposed as distinct variants under the product
    if (Array.isArray(product.combos)) {
      for (const combo of product.combos) {
        if (combo.isActive === false) continue;
        const cId = Number(combo.shiprocketVariantId || deriveNumericCatalogId('combo', combo.id));
        const cTitle = combo.name || `Pack of ${combo.quantity || 2}`;
        packOptionValues.push(cTitle);
        const comboQtyUnits = Math.max(1, Number(combo.quantity || 2));
        const comboComparePrice = combo.mrp || Number(product.mrp || product.price) * comboQtyUnits;
        const availableComboStock = Math.floor(Math.max(0, Number(product.stock ?? 0)) / comboQtyUnits);

        variants.push({
          id: cId,
          title: cTitle,
          price: Number(combo.price).toFixed(2),
          compare_at_price: Number(comboComparePrice).toFixed(2),
          sku: `${product.sku}-COMBO-${comboQtyUnits}`,
          quantity: availableComboStock,
          created_at: combo.createdAt ? new Date(combo.createdAt).toISOString() : createdAt,
          updated_at: combo.updatedAt ? new Date(combo.updatedAt).toISOString() : updatedAt,
          taxable: true,
          grams: grams * comboQtyUnits,
          weight: Number((weight * comboQtyUnits).toFixed(2)),
          weight_unit: weightUnit,
          image: { src: toAbsoluteAssetUrl(combo.image || product.primaryImage) },
          option_values: { Pack: cTitle }
        });
      }
    }

    const statusNormalized = (product.status || '').toLowerCase();
    const srStatus: 'active' | 'draft' | 'archived' =
      statusNormalized === 'published' || statusNormalized === 'active'
        ? 'active'
        : statusNormalized === 'hidden'
          ? 'archived'
          : 'draft';

    const categoryName = typeof product.category === 'string'
      ? product.category
      : product.category?.name || product.dosageForm || 'Ayurvedic Medicine';

    const tagsList = [
      categoryName,
      product.dosageForm,
      product.brandName || product.brand,
      product.isRxRequired ? 'Rx' : 'OTC'
    ].filter(Boolean);

    const bodyHtml = [
      product.shortBenefit ? `<p><strong>${product.shortBenefit}</strong></p>` : '',
      product.description ? `<p>${product.description}</p>` : '',
      product.composition ? `<p><strong>Composition:</strong> ${product.composition}</p>` : '',
      product.directions ? `<p><strong>Directions:</strong> ${product.directions}</p>` : ''
    ].filter(Boolean).join('');

    return {
      id: shiprocketProductId,
      title: product.name,
      body_html: bodyHtml || `<p>${product.name}</p>`,
      vendor: product.brandName || product.brand || product.manufacturer || 'MedStore',
      product_type: categoryName,
      created_at: createdAt,
      handle: product.slug || product.id,
      updated_at: updatedAt,
      tags: tagsList.join(', '),
      status: srStatus,
      image: { src: primaryImageSrc },
      options: [
        {
          name: 'Pack',
          values: Array.from(new Set(packOptionValues))
        }
      ],
      variants
    };
  }

  /**
   * Formats a Category into exact Shiprocket collection format.
   */
  public async toShiprocketCollection(category: any): Promise<ShiprocketCatalogCollection> {
    const collectionId = await this.ensureCollectionNumericId(category);
    const createdAt = category.createdAt ? new Date(category.createdAt).toISOString() : new Date().toISOString();
    const updatedAt = category.updatedAt ? new Date(category.updatedAt).toISOString() : createdAt;

    return {
      id: collectionId,
      title: category.name,
      body_html: `<p>${category.description || category.name}</p>`,
      handle: category.slug || category.id,
      image: { src: toAbsoluteAssetUrl(category.imageUrl) },
      created_at: createdAt,
      updated_at: updatedAt
    };
  }

  /**
   * 1a. GET /catalog/products?page&limit
   */
  public async getPaginatedProducts(page: number = 1, limit: number = 100): Promise<{ total: number; products: ShiprocketCatalogProduct[] }> {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(250, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;

    let rawProducts: any[] = [];
    let total = 0;

    try {
      const [items, count] = await Promise.all([
        prisma.product.findMany({
          where: { status: 'Published' },
          skip,
          take: safeLimit,
          orderBy: { createdAt: 'desc' },
          include: {
            category: true,
            variants: true,
            combos: { where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { quantity: 'asc' }] }
          }
        }),
        prisma.product.count({ where: { status: 'Published' } })
      ]);
      rawProducts = items;
      total = count;
    } catch {
      const activeList = store.products.filter(p => (p.status || 'Published') === 'Published');
      total = activeList.length;
      rawProducts = activeList.slice(skip, skip + safeLimit);
    }

    // Also include store fallback if DB returned 0 while store has items
    if (total === 0 && store.products.length > 0) {
      const activeList = store.products.filter(p => (p.status || 'Published') === 'Published');
      total = activeList.length;
      rawProducts = activeList.slice(skip, skip + safeLimit);
    }

    const products = await Promise.all(rawProducts.map(p => this.toShiprocketProduct(p)));
    return { total, products };
  }

  /**
   * 1b. GET /catalog/collections?page&limit
   */
  public async getPaginatedCollections(page: number = 1, limit: number = 100): Promise<{ total: number; collections: ShiprocketCatalogCollection[] }> {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(250, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;

    let rawCategories: any[] = [];
    let total = 0;

    try {
      const [items, count] = await Promise.all([
        prisma.category.findMany({
          where: { isActive: true },
          skip,
          take: safeLimit,
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
        }),
        prisma.category.count({ where: { isActive: true } })
      ]);
      rawCategories = items;
      total = count;
    } catch {
      total = store.categories.length;
      rawCategories = store.categories.slice(skip, skip + safeLimit);
    }

    if (total === 0 && store.categories.length > 0) {
      total = store.categories.length;
      rawCategories = store.categories.slice(skip, skip + safeLimit);
    }

    const collections = await Promise.all(rawCategories.map(c => this.toShiprocketCollection(c)));
    return { total, collections };
  }

  /**
   * 1c. GET /catalog/collection-products?collection_id&page&limit
   */
  public async getCollectionProducts(
    collectionIdParam: string,
    page: number = 1,
    limit: number = 100
  ): Promise<{ total: number; products: ShiprocketCatalogProduct[] }> {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(250, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;
    const isNumeric = /^\d+$/.test(collectionIdParam);

    let matchedCategory: any = null;
    try {
      matchedCategory = await prisma.category.findFirst({
        where: isNumeric
          ? { OR: [{ shiprocketCollectionId: BigInt(collectionIdParam) }, { id: collectionIdParam }] }
          : { OR: [{ id: collectionIdParam }, { slug: collectionIdParam }] }
      });

      if (!matchedCategory && isNumeric) {
        const allCats = await prisma.category.findMany({ where: { isActive: true } });
        for (const cat of allCats) {
          const numId = await this.ensureCollectionNumericId(cat);
          if (numId === Number(collectionIdParam)) {
            matchedCategory = cat;
            break;
          }
        }
      }

      if (matchedCategory) {
        const where = { categoryId: matchedCategory.id, status: 'Published' };
        const [items, total] = await Promise.all([
          prisma.product.findMany({
            where,
            skip,
            take: safeLimit,
            orderBy: { createdAt: 'desc' },
            include: {
              category: true,
              variants: true,
              combos: { where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { quantity: 'asc' }] }
            }
          }),
          prisma.product.count({ where })
        ]);
        const products = await Promise.all(items.map(p => this.toShiprocketProduct(p)));
        return { total, products };
      }
    } catch {
      // Fallback to store
    }

    // In-memory store fallback
    const catFromStore = store.categories.find(c =>
      c.id === collectionIdParam ||
      c.slug === collectionIdParam ||
      (isNumeric && deriveNumericCatalogId('collection', c.id) === Number(collectionIdParam))
    );

    if (!catFromStore) {
      return { total: 0, products: [] };
    }

    const filtered = store.products.filter(
      p => (p.status || 'Published') === 'Published' &&
        (p.categoryId === catFromStore.id || p.category?.toLowerCase() === catFromStore.name.toLowerCase())
    );
    const paged = filtered.slice(skip, skip + safeLimit);
    const products = await Promise.all(paged.map(p => this.toShiprocketProduct(p)));
    return { total: filtered.length, products };
  }

  /**
   * Resolves a Shiprocket variant_id back to internal Product / Combo / Variant.
   */
  public async resolveShiprocketVariantId(variantIdStr: string): Promise<ResolvedCatalogVariant | null> {
    const isNumeric = /^\d+$/.test(String(variantIdStr).trim());
    if (!isNumeric) {
      return null;
    }
    const targetBigInt = BigInt(String(variantIdStr).trim());
    const targetNum = Number(targetBigInt);

    try {
      // 1. Check Product default variant
      const prodDefault = await prisma.product.findFirst({
        where: { shiprocketDefaultVariantId: targetBigInt },
        include: { category: true }
      });
      if (prodDefault) {
        return {
          numericVariantId: targetNum,
          product: prodDefault,
          title: prodDefault.name,
          price: prodDefault.price,
          mrp: prodDefault.mrp,
          sku: prodDefault.sku,
          imageUrl: toAbsoluteAssetUrl(prodDefault.primaryImage),
          stock: prodDefault.stock
        };
      }

      // 2. Check ProductVariant
      const pv = await prisma.productVariant.findFirst({
        where: { shiprocketVariantId: targetBigInt },
        include: { product: true }
      });
      if (pv && pv.product) {
        return {
          numericVariantId: targetNum,
          product: pv.product,
          variant: pv,
          title: `${pv.product.name} (${pv.name})`,
          price: pv.price,
          mrp: pv.mrp,
          sku: pv.sku,
          imageUrl: toAbsoluteAssetUrl(pv.product.primaryImage),
          stock: pv.stock
        };
      }

      // 3. Check ProductCombo
      const combo = await prisma.productCombo.findFirst({
        where: { shiprocketVariantId: targetBigInt },
        include: { product: true }
      });
      if (combo && combo.product) {
        return {
          numericVariantId: targetNum,
          product: combo.product,
          combo,
          title: `${combo.product.name} (${combo.name})`,
          price: combo.price,
          mrp: combo.mrp || combo.product.mrp * (combo.quantity || 2),
          sku: `${combo.product.sku}-COMBO-${combo.quantity}`,
          imageUrl: toAbsoluteAssetUrl(combo.image || combo.product.primaryImage),
          stock: Math.floor(combo.product.stock / Math.max(1, combo.quantity || 2))
        };
      }

      // 4. Fallback scan if DB records didn't have shiprocketVariantId materialized yet
      const allProds = await prisma.product.findMany({
        include: { variants: true, combos: true }
      });
      for (const p of allProds) {
        if (deriveNumericCatalogId('default-variant', p.id) === targetNum) {
          await this.ensureProductNumericIds(p);
          return {
            numericVariantId: targetNum,
            product: p,
            title: p.name,
            price: p.price,
            mrp: p.mrp,
            sku: p.sku,
            imageUrl: toAbsoluteAssetUrl(p.primaryImage),
            stock: p.stock
          };
        }
        for (const v of p.variants) {
          if (deriveNumericCatalogId('variant', v.id) === targetNum) {
            await this.ensureProductNumericIds(p);
            return {
              numericVariantId: targetNum,
              product: p,
              variant: v,
              title: `${p.name} (${v.name})`,
              price: v.price,
              mrp: v.mrp,
              sku: v.sku,
              imageUrl: toAbsoluteAssetUrl(p.primaryImage),
              stock: v.stock
            };
          }
        }
        for (const c of p.combos) {
          if (deriveNumericCatalogId('combo', c.id) === targetNum) {
            await this.ensureProductNumericIds(p);
            return {
              numericVariantId: targetNum,
              product: p,
              combo: c,
              title: `${p.name} (${c.name})`,
              price: c.price,
              mrp: c.mrp || p.mrp * (c.quantity || 2),
              sku: `${p.sku}-COMBO-${c.quantity}`,
              imageUrl: toAbsoluteAssetUrl(c.image || p.primaryImage),
              stock: Math.floor(p.stock / Math.max(1, c.quantity || 2))
            };
          }
        }
      }
    } catch {
      // Offline / in-memory store fallback
    }

    for (const p of store.products) {
      const defNum = p.shiprocketDefaultVariantId ? Number(p.shiprocketDefaultVariantId) : deriveNumericCatalogId('default-variant', p.id);
      if (defNum === targetNum) {
        return {
          numericVariantId: targetNum,
          product: p,
          title: p.name,
          price: p.price,
          mrp: p.mrp,
          sku: p.sku,
          imageUrl: toAbsoluteAssetUrl(p.primaryImage),
          stock: p.stock
        };
      }
      const combos: any[] = (p as any).combos || [];
      for (const c of combos) {
        const cNum = c.shiprocketVariantId ? Number(c.shiprocketVariantId) : deriveNumericCatalogId('combo', c.id);
        if (cNum === targetNum) {
          return {
            numericVariantId: targetNum,
            product: p,
            combo: c,
            title: `${p.name} (${c.name})`,
            price: c.price,
            mrp: c.mrp || p.mrp * (c.quantity || 2),
            sku: `${p.sku}-COMBO-${c.quantity}`,
            imageUrl: toAbsoluteAssetUrl(c.image || p.primaryImage),
            stock: Math.floor(p.stock / Math.max(1, c.quantity || 2))
          };
        }
      }
    }

    return null;
  }

  /**
   * Resolves internal productId + optional comboId -> Shiprocket numeric variant_id string.
   */
  public async getVariantIdForCartItem(product: any, combo?: any, variant?: any): Promise<string> {
    await this.ensureProductNumericIds(product);
    if (combo) {
      if (!combo.shiprocketVariantId) {
        combo.shiprocketVariantId = BigInt(deriveNumericCatalogId('combo', combo.id));
        try {
          await prisma.productCombo.update({
            where: { id: combo.id },
            data: { shiprocketVariantId: combo.shiprocketVariantId }
          });
        } catch {}
      }
      return String(Number(combo.shiprocketVariantId));
    }
    if (variant) {
      return String(Number(variant.shiprocketVariantId || deriveNumericCatalogId('variant', variant.id)));
    }
    if (Array.isArray(product.variants) && product.variants.length > 0) {
      const first = product.variants[0];
      return String(Number(first.shiprocketVariantId || deriveNumericCatalogId('variant', first.id)));
    }
    return String(Number(product.shiprocketDefaultVariantId || deriveNumericCatalogId('default-variant', product.id)));
  }

  /**
   * Dispatches non-blocking Product Webhook to Shiprocket on create/update/delete/stock change.
   */
  public async syncProductToShiprocket(productOrId: any): Promise<boolean> {
    if (!shiprocketClient.isConfigured()) {
      return false;
    }

    try {
      let product = typeof productOrId === 'string'
        ? await prisma.product.findUnique({
            where: { id: productOrId },
            include: { category: true, variants: true, combos: true }
          }).catch(() => store.products.find(p => p.id === productOrId))
        : productOrId;

      if (!product) return false;

      // Ensure full relations if caller passed plain object
      if (!product.combos || !product.variants) {
        try {
          const full = await prisma.product.findUnique({
            where: { id: product.id },
            include: { category: true, variants: true, combos: true }
          });
          if (full) product = full;
        } catch {}
      }

      const payload = await this.toShiprocketProduct(product);
      const res = await shiprocketClient.pushProductWebhook(payload);
      if (!res.ok) {
        logger.warn(`[ShiprocketCatalog] Product webhook sync returned ${res.statusCode} for ${product.id}: ${res.error}`);
        return false;
      }
      logger.info(`[ShiprocketCatalog] Synced product ${product.id} (SR#${payload.id}) to Shiprocket`);
      return true;
    } catch (err: any) {
      logger.error(`[ShiprocketCatalog] Product webhook error: ${err.message}`);
      return false;
    }
  }

  /**
   * Dispatches non-blocking Collection Webhook to Shiprocket on category create/update/delete.
   */
  public async syncCollectionToShiprocket(categoryOrId: any): Promise<boolean> {
    if (!shiprocketClient.isConfigured()) {
      return false;
    }

    try {
      const category = typeof categoryOrId === 'string'
        ? await prisma.category.findUnique({ where: { id: categoryOrId } })
            .catch(() => store.categories.find(c => c.id === categoryOrId))
        : categoryOrId;

      if (!category) return false;

      const payload = await this.toShiprocketCollection(category);
      const res = await shiprocketClient.pushCollectionWebhook(payload);
      if (!res.ok) {
        logger.warn(`[ShiprocketCatalog] Collection webhook sync returned ${res.statusCode} for ${category.id}: ${res.error}`);
        return false;
      }
      logger.info(`[ShiprocketCatalog] Synced collection ${category.id} (SR#${payload.id}) to Shiprocket`);
      return true;
    } catch (err: any) {
      logger.error(`[ShiprocketCatalog] Collection webhook error: ${err.message}`);
      return false;
    }
  }

  /**
   * Queues background non-blocking product webhook sync.
   */
  public triggerProductSyncAsync(productOrId: any): void {
    setImmediate(() => {
      this.syncProductToShiprocket(productOrId).catch(() => {});
    });
  }

  /**
   * Queues background non-blocking collection webhook sync.
   */
  public triggerCollectionSyncAsync(categoryOrId: any): void {
    setImmediate(() => {
      this.syncCollectionToShiprocket(categoryOrId).catch(() => {});
    });
  }
}

export const shiprocketCatalogService = new ShiprocketCatalogService();
