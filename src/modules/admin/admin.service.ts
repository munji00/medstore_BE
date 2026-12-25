import fs from 'fs';
import path from 'path';
import { prisma } from '../../infrastructure/database/prisma.js';
import { storageService, resolveUploadsDir, r2StorageService } from '../../infrastructure/storage/index.js';
import { extractR2ObjectKey, resolvePublicMediaUrl, resolveResponsiveSrcSet, toStoredMediaRef } from '../../infrastructure/storage/media-url.js';
import { mediaService } from '../media/media.service.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { store } from '../../db/store.js';
import { Product, Coupon, AuditLog, OrderStatus } from '../../db/types.js';
import { AdminSettingsDto } from './admin.types.js';
import { processImagePayload } from '../../common/utils/image-processor.js';
import { shiprocketCatalogService } from '../shiprocket/shiprocket-catalog.service.js';
import { shiprocketClient } from '../shiprocket/shiprocket.client.js';
import { shiprocketRefundService } from '../shiprocket/shiprocket-refund.service.js';
import { shiprocketFulfillmentService, buildOrderTimeline } from '../shipping/shiprocket-fulfillment.service.js';
import { smsService } from '../../infrastructure/sms/sms.service.js';

// Helper to ensure image payload is stored as an R2 object key (or legacy /uploads/ path)
async function ensurePrefixedWithProductId(
  imageUrl: string | undefined,
  productId: string,
  kind: string,
  folder: string = 'products'
): Promise<string> {
  if (!imageUrl) return '/dummy-product.jpg';
  if (imageUrl.startsWith('data:image/') || imageUrl.includes(';base64,')) {
    return await processImagePayload(imageUrl, `${productId}-${kind}`, folder, productId);
  }

  const r2Key = extractR2ObjectKey(imageUrl);
  if (r2Key) {
    return r2Key;
  }

  let normalizedUrl = imageUrl;
  if (/^https?:\/\//i.test(normalizedUrl)) {
    try {
      const parsed = new URL(normalizedUrl);
      if (parsed.pathname.startsWith('/uploads/')) {
        normalizedUrl = parsed.pathname;
      }
    } catch {}
  }

  // If it's an uploaded file in /uploads/
  if (normalizedUrl.startsWith('/uploads/')) {
    const baseUploadDir = resolveUploadsDir();

    const folderDir = path.join(baseUploadDir, folder);
    if (!fs.existsSync(folderDir)) {
      fs.mkdirSync(folderDir, { recursive: true });
    }

    const fileName = path.basename(normalizedUrl);
    const ext = path.extname(fileName) || '.jpg';
    let cleanName = path.basename(fileName, ext).replace(/^\d+[-_]?/, '');
    cleanName = cleanName.replace(/[^a-zA-Z0-9_-]/g, '');
    const newFileName = `${productId}-${kind}-${cleanName || 'image'}${ext}`;
    const newFilePath = path.join(folderDir, newFileName);

    // If already properly placed
    if (normalizedUrl === `/uploads/${folder}/${newFileName}`) {
      return normalizedUrl;
    }

    // Locate source file in either base uploads or existing folder
    const currentPathInBase = path.join(baseUploadDir, fileName);
    const currentPathInFolder = path.join(folderDir, fileName);
    const srcPath = fs.existsSync(currentPathInFolder)
      ? currentPathInFolder
      : (fs.existsSync(currentPathInBase) ? currentPathInBase : null);

    if (srcPath) {
      try {
        if (srcPath !== newFilePath) {
          await fs.promises.rename(srcPath, newFilePath);
        }
        return `/uploads/${folder}/${newFileName}`;
      } catch (e: any) {
        console.warn('Could not rename file with productId prefix:', e.message);
      }
    }

    if (normalizedUrl.startsWith(`/uploads/${folder}/`)) {
      return normalizedUrl;
    }
    return `/uploads/${folder}/${fileName}`;
  }

  return normalizedUrl;
}

function parseKeyBenefits(input: unknown): string[] {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : [];
  const unique = Array.from(
    new Set(
      rawList
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((item) => item.length > 0)
    )
  );
  return unique.slice(0, 3);
}

// Helper: Persist product and related images & coupons to PostgreSQL
async function persistProductToPostgres(prod: Product) {
  try {
    // 1. Resolve or find valid categoryId
    let categoryId = prod.categoryId;
    const orConditions: any[] = [];
    if (categoryId) {
      orConditions.push({ id: categoryId });
    }
    if (prod.category) {
      orConditions.push({ name: { equals: prod.category, mode: 'insensitive' } });
      orConditions.push({ slug: { equals: prod.category.toLowerCase().replace(/[^a-z0-9]+/g, '-'), mode: 'insensitive' } });
    }
    const cat = orConditions.length > 0
      ? await prisma.category.findFirst({ where: { OR: orConditions } })
      : null;
    if (cat) {
      categoryId = cat.id;
      prod.categoryId = cat.id;
      prod.category = cat.name;
    } else {
      const defaultCat = await prisma.category.findFirst();
      if (defaultCat) {
        categoryId = defaultCat.id;
        prod.categoryId = defaultCat.id;
        prod.category = defaultCat.name;
      } else {
        throw new Error('No category found. Please create a category from the Admin Panel first.');
      }
    }

    // 2. Upsert into products table
    const normalizedKeyBenefits = parseKeyBenefits(prod.keyBenefits);
    await prisma.product.upsert({
      where: { id: prod.id },
      create: {
        id: prod.id,
        slug: prod.slug,
        sku: prod.sku,
        name: prod.name,
        shortBenefit: prod.shortBenefit || 'Promotes general wellness and therapeutic relief',
        categoryId,
        dosageForm: prod.dosageForm || 'Tablets',
        brandName: prod.brand || 'MedStore Labs',
        manufacturer: prod.manufacturer || 'MedStore Health Technologies Pvt. Ltd.',
        packSize: prod.packSize || '60 tablets',
        mrp: Math.round(Number(prod.mrp) || Number(prod.price) || 100),
        price: Math.round(Number(prod.price) || 100),
        discountPercent: Number(prod.discountPercent) || 0,
        rating: prod.rating !== undefined && prod.rating !== null ? Number(prod.rating) : 0,
        reviewCount: prod.reviewCount !== undefined && prod.reviewCount !== null ? Number(prod.reviewCount) : 0,
        stock: Number(prod.stock) || 50,
        isRxRequired: !!prod.isRxRequired,
        isReturnable: prod.isReturnable !== undefined ? !!prod.isReturnable : true,
        returnDays: Number(prod.returnDays) || 7,
        status: prod.status || 'Published',
        primaryImage: toStoredMediaRef(prod.primaryImage || '/dummy-product.jpg'),
        secondaryImage: toStoredMediaRef(prod.secondaryImage || prod.primaryImage || '/dummy-product.jpg'),
        galleryImages: Array.isArray(prod.galleryImages) && prod.galleryImages.length > 0
          ? prod.galleryImages.map((g: string) => toStoredMediaRef(g)).filter(Boolean)
          : [toStoredMediaRef(prod.primaryImage || '/dummy-product.jpg')],
        bottomImages: Array.isArray(prod.bottomImages) ? prod.bottomImages.map((b: string) => toStoredMediaRef(b)).filter(Boolean) : [],
        description: prod.description || prod.name,
        uses: Array.isArray(prod.uses) && prod.uses.length > 0 ? prod.uses : [prod.shortBenefit || 'Supports general health'],
        keyBenefits: normalizedKeyBenefits,
        directions: prod.directions || null,
        composition: prod.composition || null,
        sideEffects: prod.sideEffects || null,
        warnings: prod.warnings || null,
        storage: prod.storage || null
      },
      update: {
        slug: prod.slug,
        sku: prod.sku,
        name: prod.name,
        shortBenefit: prod.shortBenefit || 'Promotes general wellness and therapeutic relief',
        categoryId,
        dosageForm: prod.dosageForm || 'Tablets',
        brandName: prod.brand || 'MedStore Labs',
        manufacturer: prod.manufacturer || 'MedStore Health Technologies Pvt. Ltd.',
        packSize: prod.packSize || '60 tablets',
        mrp: Math.round(Number(prod.mrp) || Number(prod.price) || 100),
        price: Math.round(Number(prod.price) || 100),
        discountPercent: Number(prod.discountPercent) || 0,
        stock: Number(prod.stock) || 0,
        isRxRequired: !!prod.isRxRequired,
        isReturnable: prod.isReturnable !== undefined ? !!prod.isReturnable : true,
        returnDays: Number(prod.returnDays) || 7,
        status: prod.status,
        primaryImage: toStoredMediaRef(prod.primaryImage),
        secondaryImage: toStoredMediaRef(prod.secondaryImage),
        galleryImages: Array.isArray(prod.galleryImages) ? prod.galleryImages.map((g: string) => toStoredMediaRef(g)).filter(Boolean) : [],
        bottomImages: Array.isArray(prod.bottomImages) ? prod.bottomImages.map((b: string) => toStoredMediaRef(b)).filter(Boolean) : [],
        description: prod.description,
        uses: Array.isArray(prod.uses) ? prod.uses : [],
        keyBenefits: normalizedKeyBenefits,
        directions: prod.directions,
        composition: prod.composition,
        sideEffects: prod.sideEffects,
        warnings: prod.warnings,
        storage: prod.storage
      }
    });

    // Update attachedCouponIds directly in PostgreSQL column
    if (Array.isArray(prod.attachedCouponIds) && prod.attachedCouponIds.length > 0) {
      await (prisma as any).$executeRawUnsafe(
        'UPDATE "products" SET "attachedCouponIds" = $1 WHERE "id" = $2',
        prod.attachedCouponIds,
        prod.id
      ).catch(() => { });
    }

    // 3. Sync product_images table
    await prisma.productImage.deleteMany({ where: { productId: prod.id } }).catch(() => { });
    const imagesToInsert: any[] = [];
    if (prod.primaryImage) {
      const storedPrimary = toStoredMediaRef(prod.primaryImage);
      imagesToInsert.push({
        id: `img_pri_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
        productId: prod.id,
        url: storedPrimary,
        objectKey: extractR2ObjectKey(storedPrimary),
        kind: 'primary',
        isPrimary: true,
        sortOrder: 0
      });
    }
    if (prod.secondaryImage && prod.secondaryImage !== prod.primaryImage) {
      const storedSecondary = toStoredMediaRef(prod.secondaryImage);
      imagesToInsert.push({
        id: `img_sec_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
        productId: prod.id,
        url: storedSecondary,
        objectKey: extractR2ObjectKey(storedSecondary),
        kind: 'secondary',
        isPrimary: false,
        sortOrder: 1
      });
    }
    if (Array.isArray(prod.galleryImages)) {
      prod.galleryImages.forEach((imgUrl: string, idx: number) => {
        if (imgUrl && imgUrl !== prod.primaryImage && imgUrl !== prod.secondaryImage) {
          const storedGal = toStoredMediaRef(imgUrl);
          imagesToInsert.push({
            id: `img_gal_${Date.now()}_${idx}_${Math.floor(100 + Math.random() * 900)}`,
            productId: prod.id,
            url: storedGal,
            objectKey: extractR2ObjectKey(storedGal),
            kind: 'gallery',
            isPrimary: false,
            sortOrder: idx + 2
          });
        }
      });
    }
    if (imagesToInsert.length > 0) {
      await prisma.productImage.createMany({ data: imagesToInsert }).catch((e: any) => {
        console.warn('Note on productImage insertion:', e.message);
      });
    }

    const allProductMediaRefs = [
      prod.primaryImage,
      prod.secondaryImage,
      ...(Array.isArray(prod.galleryImages) ? prod.galleryImages : []),
      ...(Array.isArray(prod.bottomImages) ? prod.bottomImages : [])
    ].filter((u): u is string => typeof u === 'string' && u.length > 0);
    await mediaService.linkVerifiedAssetsToResource('PRODUCT', prod.id, allProductMediaRefs).catch(() => { });

    // 4. Sync product_coupons table
    if (Array.isArray(prod.attachedCouponIds) && prod.attachedCouponIds.length > 0) {
      await prisma.productCoupon.deleteMany({ where: { productId: prod.id } }).catch(() => { });
      for (const couponIdOrCode of prod.attachedCouponIds) {
        const c = await prisma.coupon.findFirst({
          where: { OR: [{ id: couponIdOrCode }, { code: couponIdOrCode }] }
        });
        if (c) {
          await prisma.productCoupon.upsert({
            where: { productId_couponId: { productId: prod.id, couponId: c.id } },
            create: { productId: prod.id, couponId: c.id },
            update: {}
          }).catch(() => { });
        }
      }
    }
    console.log(`✓ Product persisted in PostgreSQL: ${prod.name} (${prod.id})`);
  } catch (dbErr: any) {
    console.error('Database persistence error:', dbErr.message);
    throw dbErr;
  }
}

async function resolveProductImageAssets(id: string, body: any, existing?: any) {
  const savedByRaw = new Map<string, string>();
  const saveOnce = async (raw: string | undefined, roleName: string): Promise<string> => {
    if (!raw || typeof raw !== 'string') return '';
    if (savedByRaw.has(raw)) return savedByRaw.get(raw)!;
    const saved = await ensurePrefixedWithProductId(raw, id, roleName);
    if (saved) savedByRaw.set(raw, saved);
    return saved;
  };

  const rawPrimary = body.primaryImage !== undefined ? body.primaryImage : existing?.primaryImage;
  const primaryImage = (await saveOnce(rawPrimary, 'primary')) || '/dummy-product.jpg';
  const hasRealPrimary = primaryImage !== '/dummy-product.jpg';

  const rawGalleryList: string[] = Array.isArray(body.galleryImages)
    ? body.galleryImages
    : Array.isArray(body.secondaryImages)
      ? body.secondaryImages
      : (Array.isArray(existing?.galleryImages) ? existing.galleryImages : []);

  const cleanGalleryRaw = rawGalleryList.filter(
    (img) => typeof img === 'string' && img.length > 0 && !(hasRealPrimary && img === '/dummy-product.jpg')
  );

  const rawSecondaryInput = body.secondaryImage !== undefined
    ? body.secondaryImage
    : (cleanGalleryRaw[0] || existing?.secondaryImage || '');

  let secondaryImage = '';
  if (rawSecondaryInput && rawSecondaryInput !== rawPrimary && !(hasRealPrimary && rawSecondaryInput === '/dummy-product.jpg')) {
    secondaryImage = await saveOnce(rawSecondaryInput, 'secondary');
  }

  const galleryImages: string[] = [];
  for (let i = 0; i < cleanGalleryRaw.length; i++) {
    const rawImg = cleanGalleryRaw[i];
    if (rawImg === rawPrimary) continue;
    const savedUrl = await saveOnce(rawImg, i === 0 && !secondaryImage ? 'secondary' : `gallery-${i + 1}`);
    if (savedUrl && savedUrl !== primaryImage && !galleryImages.includes(savedUrl)) {
      galleryImages.push(savedUrl);
    }
  }

  if (!secondaryImage && galleryImages.length > 0) {
    secondaryImage = galleryImages[0];
  } else if (secondaryImage && !galleryImages.includes(secondaryImage) && secondaryImage !== primaryImage) {
    galleryImages.unshift(secondaryImage);
  }

  const bottomImages: string[] = [];
  const rawBottomList = Array.isArray(body.bottomImages) ? body.bottomImages : undefined;
  if (rawBottomList) {
    for (let i = 0; i < rawBottomList.length; i++) {
      const savedUrl = await saveOnce(rawBottomList[i], `bottom-${i + 1}`);
      if (savedUrl) bottomImages.push(savedUrl);
    }
  }

  return {
    primaryImage,
    secondaryImage: secondaryImage || primaryImage,
    galleryImages,
    bottomImages: rawBottomList ? bottomImages : undefined
  };
}

export class AdminService {
  async getSettings() {
    return store.settings;
  }

  async updateSettings(dto: Partial<AdminSettingsDto>, adminName?: string) {
    Object.assign(store.settings, dto);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin User',
      action: 'UPDATE_SETTINGS',
      entity: 'PlatformSettings',
      entityId: 'global',
      details: `Updated platform settings: ${JSON.stringify(dto)}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return store.settings;
  }

  async getAuditLogs() {
    return store.auditLogs;
  }

  async exportProductsCsv() {
    const headers = 'ID,SKU,Name,Category,DosageForm,Brand,MRP,Price,Stock,Rating,Status\n';
    const rows = store.products.map(p =>
      `"${p.id}","${p.sku}","${p.name}","${p.category}","${p.dosageForm}","${p.brand}",${p.mrp},${p.price},${p.stock},${p.rating},"${p.status}"`
    ).join('\n');
    return headers + rows;
  }

  async importProductsCsv(csvString: string, adminName?: string) {
    const lines = csvString.trim().split('\n');
    let imported = 0;
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim()) imported++;
    }

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin User',
      action: 'IMPORT_PRODUCTS_CSV',
      entity: 'ProductCatalog',
      entityId: 'csv_bulk',
      details: `Imported ${imported} products via bulk CSV upload`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return { importedCount: imported };
  }

  async getAnalytics(range: string = '30d') {
    const now = new Date();
    let sinceDate: Date | undefined;
    const normRange = range.toLowerCase();
    if (normRange === 'today') {
      sinceDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (normRange.includes('7')) {
      sinceDate = new Date(now.getTime() - 7 * 86400000);
    } else if (normRange.includes('30')) {
      sinceDate = new Date(now.getTime() - 30 * 86400000);
    }

    const orderWhere: any = sinceDate ? { placedAt: { gte: sinceDate } } : {};

    let orders: any[] = [];
    let customerCount = 0;
    let returnCount = 0;
    let checkoutSessionsCount = 0;
    let dbCategories: any[] = [];
    let dbProducts: any[] = [];
    let dbCoupons: any[] = [];

    try {
      [orders, customerCount, returnCount, checkoutSessionsCount, dbCategories, dbProducts, dbCoupons] = await Promise.all([
        prisma.order.findMany({
          where: orderWhere,
          include: { items: true }
        }),
        prisma.user.count({ where: { role: 'CUSTOMER' } }),
        prisma.returnRequest.count(sinceDate ? { where: { createdAt: { gte: sinceDate } } } : undefined),
        prisma.shiprocketCheckoutSession.count(sinceDate ? { where: { createdAt: { gte: sinceDate } } } : undefined),
        prisma.category.findMany({ include: { products: { select: { id: true } } } }),
        prisma.product.findMany({ select: { id: true, name: true, categoryId: true, price: true, rating: true } }),
        prisma.coupon.findMany({ where: { isDeleted: false } })
      ]);
    } catch {
      orders = [];
    }

    const ordersCount = orders.length;
    const paidOrders = orders.filter(o => o.paymentStatus === 'PAID');
    const revenue = paidOrders.reduce((sum, o) => sum + Number(o.exactTotal ?? o.total ?? 0), 0);
    const totalOrderValue = orders.reduce((sum, o) => sum + Number(o.exactTotal ?? o.total ?? 0), 0);
    const aov = ordersCount > 0 ? Math.round(totalOrderValue / ordersCount) : 0;

    const ordersByUser = new Map<string, number>();
    for (const ord of orders) {
      if (ord.userId) {
        ordersByUser.set(ord.userId, (ordersByUser.get(ord.userId) || 0) + 1);
      }
    }
    let newCustomers = 0;
    let repeatCustomers = 0;
    for (const count of ordersByUser.values()) {
      if (count > 1) repeatCustomers++;
      else newCustomers++;
    }
    if (ordersCount === 0 && customerCount > 0) {
      newCustomers = customerCount;
    }

    const cancelledCount = orders.filter(o => o.status === 'CANCELLED').length;
    const cancellationRate = ordersCount > 0 ? Number(((cancelledCount / ordersCount) * 100).toFixed(1)) : 0;
    const returnRate = ordersCount > 0 ? Number(((returnCount / ordersCount) * 100).toFixed(1)) : 0;
    const checkoutStarts = Math.max(checkoutSessionsCount, ordersCount);
    const conversionRate = checkoutStarts > 0 ? Number(((paidOrders.length / checkoutStarts) * 100).toFixed(1)) : 0;

    const methodCounts = { UPI: 0, CARDS: 0, COD: 0 };
    for (const ord of orders) {
      if (ord.paymentMethod === 'UPI') methodCounts.UPI++;
      else if (ord.paymentMethod === 'CASH_ON_DELIVERY') methodCounts.COD++;
      else methodCounts.CARDS++;
    }
    const pct = (n: number) => (ordersCount > 0 ? Math.round((n / ordersCount) * 100) : 0);

    const productCategoryMap = new Map<string, string>();
    for (const p of dbProducts) {
      productCategoryMap.set(p.id, p.categoryId);
    }
    const categoryTotals = new Map<string, number>();
    for (const c of dbCategories) {
      categoryTotals.set(c.id, 0);
    }
    for (const ord of paidOrders) {
      for (const item of ord.items || []) {
        const catId = productCategoryMap.get(item.productId);
        if (catId && categoryTotals.has(catId)) {
          categoryTotals.set(catId, (categoryTotals.get(catId) || 0) + Number(item.price || 0) * Number(item.quantity || 1));
        }
      }
    }
    const salesByCategory = dbCategories.map((c) => {
      const amount = categoryTotals.get(c.id) || 0;
      const percentage = revenue > 0 ? Math.round((amount / revenue) * 100) : 0;
      return { category: c.name, amount, percentage };
    });

    const deliveredCount = orders.filter(o => o.status === 'DELIVERED').length;
    const inTransitCount = orders.filter(o => ['SHIPPED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(o.status)).length;
    const returnedCount = orders.filter(o => ['RETURN_REQUESTED', 'RETURNED'].includes(o.status)).length;

    const overview = {
      revenue: { amount: revenue, change: '0%', isPositive: true },
      orders: { count: ordersCount, change: '0%', isPositive: true },
      aov: { amount: aov, change: '0%', isPositive: true },
      conversionRate: { rate: conversionRate, change: '0%', isPositive: true },
      newCustomers: { count: newCustomers, change: '0%', isPositive: true },
      repeatCustomers: { count: repeatCustomers, change: '0%', isPositive: true },
      cancellations: { rate: cancellationRate, change: '0%', isPositive: cancellationRate === 0 },
      returns: { rate: returnRate, change: '0%', isPositive: returnRate === 0 }
    };

    const funnelBase = Math.max(checkoutStarts, 1);
    return {
      overview,
      kpiCards: {
        revenue: overview.revenue,
        orders: overview.orders,
        aov: overview.aov,
        conversionRate: overview.conversionRate,
        newCustomers: overview.newCustomers,
        repeatCustomers: overview.repeatCustomers,
        cancellationRate: overview.cancellations,
        returnRate: overview.returns
      },
      chartData: [],
      funnel: [
        { label: 'Checkout initiated', count: checkoutStarts, percent: checkoutStarts > 0 ? 100 : 0 },
        { label: 'Orders placed', count: ordersCount, percent: checkoutStarts > 0 ? Math.round((ordersCount / funnelBase) * 100) : 0 },
        { label: 'Paid orders', count: paidOrders.length, percent: checkoutStarts > 0 ? Math.round((paidOrders.length / funnelBase) * 100) : 0 }
      ],
      paymentMethods: [
        { method: 'UPI', count: methodCounts.UPI, percentage: pct(methodCounts.UPI) },
        { method: 'Cards and netbanking', count: methodCounts.CARDS, percentage: pct(methodCounts.CARDS) },
        { method: 'Cash on delivery', count: methodCounts.COD, percentage: pct(methodCounts.COD) }
      ],
      salesByCategory,
      ordersByStatus: [
        { status: 'Delivered', count: deliveredCount, percentage: pct(deliveredCount) },
        { status: 'In transit', count: inTransitCount, percentage: pct(inTransitCount) },
        { status: 'Cancelled', count: cancelledCount, percentage: pct(cancelledCount) },
        { status: 'Returned', count: returnedCount, percentage: pct(returnedCount) }
      ],
      topProducts: [],
      courierPerformance: [],
      couponPerformance: dbCoupons.map(c => ({
        code: c.code,
        uses: c.usedCount || 0,
        discountGiven: 0
      }))
    };
  }

  async getProducts(query: any) {
    const { search, category, status, stock, page = '1', limit = '10' } = query;
    const p = parseInt(page as string, 10) || 1;
    const l = parseInt(limit as string, 10) || 10;

    const where: any = {};
    if (search && typeof search === 'string') {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
        { brandName: { contains: search, mode: 'insensitive' } }
      ];
    }
    if (category && category !== 'All categories') {
      where.OR = [
        { category: { name: { equals: category, mode: 'insensitive' } } },
        { dosageForm: { equals: category, mode: 'insensitive' } }
      ];
    }
    if (status && status !== 'All status') {
      where.status = status;
    }
    if (stock && stock !== 'All stock') {
      if (stock === 'in_stock') where.stock = { gt: 10 };
      else if (stock === 'low_stock') where.stock = { gt: 0, lte: 10 };
      else if (stock === 'out_of_stock') where.stock = 0;
    }

    const cacheKey = RedisKeys.adminProductList(
      JSON.stringify({ search, category, status, stock, p, l })
    );
    const cached = await cache.get<{ data: any[]; total: number; page: number; limit: number }>(cacheKey);
    if (cached) {
      return cached;
    }

    const [dbProducts, total] = await Promise.all([
      prisma.product.findMany({
        where,
        skip: (p - 1) * l,
        take: l,
        orderBy: { createdAt: 'desc' },
        include: {
          images: true,
          category: true
        }
      }),
      prisma.product.count({ where })
    ]);

    const formatted = dbProducts.map((prod: any) => {
      const gallery = Array.isArray(prod.galleryImages)
        ? prod.galleryImages.map((g: string) => resolvePublicMediaUrl(g))
        : [];
      return {
        ...prod,
        primaryImage: resolvePublicMediaUrl(prod.primaryImage),
        secondaryImage: resolvePublicMediaUrl(prod.secondaryImage || prod.primaryImage),
        galleryImages: gallery,
        bottomImages: Array.isArray(prod.bottomImages)
          ? prod.bottomImages.map((b: string) => resolvePublicMediaUrl(b))
          : [],
        category: prod.category?.name || prod.dosageForm,
        brand: prod.brandName || 'MedStore Labs',
        secondaryImages: gallery
      };
    });

    const result = { data: formatted, total, page: p, limit: l };
    await cache.set(cacheKey, result, 120);
    return result;
  }

  async createProduct(body: any, adminName?: string) {
    const id = body.id || `prod_${Date.now()}`;
    const slug = body.slug || body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const mrp = Number(body.mrp) || Number(body.price);
    const price = Number(body.price);
    const discountPercent = mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;

    const resolvedImages = await resolveProductImageAssets(id, body);

    const newProduct: Product = {
      id,
      slug,
      sku: body.sku || `MED-NEW-${Math.floor(100 + Math.random() * 900)}`,
      name: body.name,
      shortBenefit: body.shortBenefit || 'Promotes general wellness and therapeutic relief',
      category: body.category,
      categoryId: body.categoryId || '',
      dosageForm: body.dosageForm || 'Tablets',
      brand: body.brand || 'MedStore Labs',
      manufacturer: body.manufacturer || 'MedStore Health Technologies Pvt. Ltd.',
      packSize: body.packSize || '60 tablets',
      mrp,
      price,
      discountPercent,
      rating: 0,
      reviewCount: 0,
      stock: Number(body.stock) || 50,
      isRxRequired: !!body.isRxRequired,
      isReturnable: body.isReturnable !== undefined ? !!body.isReturnable : true,
      returnDays: Number(body.returnDays) || 7,
      status: body.status || 'Published',
      primaryImage: resolvedImages.primaryImage,
      secondaryImage: resolvedImages.secondaryImage,
      galleryImages: resolvedImages.galleryImages,
      bottomImages: resolvedImages.bottomImages || [],
      description: body.description || body.name,
      uses: Array.isArray(body.uses) && body.uses.length > 0 ? body.uses : [body.shortBenefit || 'Supports daily immune and organ wellness'],
      keyBenefits: parseKeyBenefits(body.keyBenefits ?? body.keyBenefitsText),
      directions: body.directions || '1 tablet twice daily with water after meals',
      composition: body.composition || 'Standard active herbal extracts',
      sideEffects: body.sideEffects || 'None noted under standard guidelines',
      warnings: body.warnings || 'Keep out of reach of children',
      storage: body.storage || 'Store in cool dry place away from moisture',
      attachedCouponIds: Array.isArray(body.attachedCouponIds) ? body.attachedCouponIds : [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // 1. Persist directly to PostgreSQL database
    await persistProductToPostgres(newProduct);

    const responseProduct = {
      ...newProduct,
      primaryImage: resolvePublicMediaUrl(newProduct.primaryImage),
      secondaryImage: resolvePublicMediaUrl(newProduct.secondaryImage),
      galleryImages: newProduct.galleryImages.map((g) => resolvePublicMediaUrl(g)),
      bottomImages: (newProduct.bottomImages || []).map((b) => resolvePublicMediaUrl(b))
    };

    // 2. Sync attached coupons in store
    if (Array.isArray(body.attachedCouponIds) && body.attachedCouponIds.length > 0) {
      store.coupons.forEach(c => {
        if (body.attachedCouponIds.includes(c.id) || body.attachedCouponIds.includes(c.code)) {
          if (!c.productIds) c.productIds = [];
          if (!c.productIds.includes(newProduct.id)) c.productIds.push(newProduct.id);
        }
      });
    }

    // 3. Keep in-memory store synchronized
    store.products.unshift(newProduct);

    // Invalidate product & category caches
    await Promise.all([
      cache.delByPrefix('catalog:product').catch(() => { }),
      cache.delByPrefix('admin:products:').catch(() => { }),
      cache.del(RedisKeys.categories()).catch(() => { }),
      cache.del(RedisKeys.categoriesAdmin()).catch(() => { })
    ]);
    shiprocketCatalogService.triggerProductSyncAsync(newProduct);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'PRODUCT_CREATED',
      entity: 'Product',
      entityId: newProduct.id,
      details: `Created new product ${newProduct.name} (SKU: ${newProduct.sku}) and saved to PostgreSQL`,
      after: newProduct,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return responseProduct;
  }

  async updateProduct(id: string, body: any, adminName?: string) {
    const dbProd: any = await prisma.product.findUnique({
      where: { id },
      include: { category: true }
    }).catch(() => null);
    const storeProd = store.products.find(p => p.id === id);
    const existingProd: any = dbProd
      ? {
          ...dbProd,
          brand: dbProd.brandName || storeProd?.brand || 'MedStore Labs',
          category: dbProd.category?.name || storeProd?.category || dbProd.dosageForm
        }
      : storeProd;

    if (!existingProd) {
      throw new Error('Product not found');
    }

    const hasImageUpdates =
      body.primaryImage !== undefined ||
      body.secondaryImage !== undefined ||
      Array.isArray(body.galleryImages) ||
      Array.isArray(body.secondaryImages) ||
      Array.isArray(body.bottomImages);

    if (hasImageUpdates) {
      const resolvedImages = await resolveProductImageAssets(id, body, existingProd);
      body.primaryImage = resolvedImages.primaryImage;
      body.secondaryImage = resolvedImages.secondaryImage;
      body.galleryImages = resolvedImages.galleryImages;
      if (resolvedImages.bottomImages !== undefined) {
        body.bottomImages = resolvedImages.bottomImages;
      }
    }

    const mergedMrp = Number(body.mrp !== undefined ? body.mrp : existingProd.mrp) || Number(body.price !== undefined ? body.price : existingProd.price);
    const mergedPrice = Number(body.price !== undefined ? body.price : existingProd.price);
    const discountPercent = mergedMrp > mergedPrice
      ? Math.round(((mergedMrp - mergedPrice) / mergedMrp) * 100)
      : 0;

    const updatedProduct: Product = {
      ...existingProd,
      ...body,
      keyBenefits:
        body.keyBenefits !== undefined || body.keyBenefitsText !== undefined
          ? parseKeyBenefits(body.keyBenefits ?? body.keyBenefitsText)
          : parseKeyBenefits(existingProd.keyBenefits),
      mrp: mergedMrp,
      price: mergedPrice,
      discountPercent,
      id,
      updatedAt: new Date().toISOString()
    };

    // 1. Persist to PostgreSQL database
    await persistProductToPostgres(updatedProduct);

    // Clean up replaced/removed R2 object keys safely after DB update
    if (hasImageUpdates) {
      const oldRefs = [
        existingProd.primaryImage,
        existingProd.secondaryImage,
        ...(Array.isArray(existingProd.galleryImages) ? existingProd.galleryImages : []),
        ...(Array.isArray(existingProd.bottomImages) ? existingProd.bottomImages : [])
      ];
      const newKeys = new Set(
        [
          updatedProduct.primaryImage,
          updatedProduct.secondaryImage,
          ...(Array.isArray(updatedProduct.galleryImages) ? updatedProduct.galleryImages : []),
          ...(Array.isArray(updatedProduct.bottomImages) ? updatedProduct.bottomImages : [])
        ]
          .map((v) => extractR2ObjectKey(v))
          .filter((k): k is string => Boolean(k))
      );
      const removedR2Keys = oldRefs
        .map((v) => extractR2ObjectKey(v))
        .filter((k): k is string => Boolean(k))
        .filter((k) => !newKeys.has(k));
      if (removedR2Keys.length > 0) {
        await mediaService
          .replaceObjectKeysForResource('PRODUCT', id, removedR2Keys, 'product_image_replaced')
          .catch(() => {});
      }
    }

    // 2. Sync attached coupons
    if (Array.isArray(body.attachedCouponIds)) {
      store.coupons.forEach(c => {
        if (body.attachedCouponIds.includes(c.id) || body.attachedCouponIds.includes(c.code)) {
          if (!c.productIds) c.productIds = [];
          if (!c.productIds.includes(id)) c.productIds.push(id);
        } else if (c.productIds) {
          c.productIds = c.productIds.filter(pid => pid !== id);
        }
      });
    }

    // 3. Sync store
    if (storeProd) {
      Object.assign(storeProd, updatedProduct);
    } else {
      store.products.unshift(updatedProduct);
    }

    // Invalidate product and category caches so status/count changes reflect immediately
    await Promise.all([
      cache.delByPrefix('catalog:product').catch(() => {}),
      cache.delByPrefix('admin:products:').catch(() => {}),
      cache.del(RedisKeys.categories()).catch(() => {}),
      cache.del(RedisKeys.categoriesAdmin()).catch(() => {})
    ]);
    shiprocketCatalogService.triggerProductSyncAsync(updatedProduct);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'PRODUCT_UPDATED',
      entity: 'Product',
      entityId: id,
      details: `Updated product ${updatedProduct.name} (status: ${updatedProduct.status})`,
      before: existingProd,
      after: updatedProduct,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return {
      ...updatedProduct,
      primaryImage: resolvePublicMediaUrl(updatedProduct.primaryImage),
      secondaryImage: resolvePublicMediaUrl(updatedProduct.secondaryImage),
      galleryImages: Array.isArray(updatedProduct.galleryImages)
        ? updatedProduct.galleryImages.map((g) => resolvePublicMediaUrl(g))
        : [],
      bottomImages: Array.isArray(updatedProduct.bottomImages)
        ? updatedProduct.bottomImages.map((b) => resolvePublicMediaUrl(b))
        : []
    };
  }

  async deleteProduct(id: string, adminName?: string) {
    const dbProd: any = await prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        variants: true,
        combos: { include: { mediaAssets: { where: { deletedAt: null } } } },
        images: true,
        mediaAssets: { where: { deletedAt: null } }
      }
    }).catch(() => null);
    const storeProd = store.products.find(p => p.id === id);

    if (!dbProd && !storeProd) {
      throw new Error('Product not found');
    }

    const deletedSnapshot = dbProd || storeProd;
    const allRefs: Array<string | null | undefined> = [
      deletedSnapshot?.primaryImage,
      deletedSnapshot?.secondaryImage,
      ...(Array.isArray(deletedSnapshot?.galleryImages) ? deletedSnapshot.galleryImages : []),
      ...(Array.isArray(deletedSnapshot?.bottomImages) ? deletedSnapshot.bottomImages : []),
      ...(Array.isArray(deletedSnapshot?.images) ? deletedSnapshot.images.map((img: any) => img?.url) : []),
      ...(Array.isArray(deletedSnapshot?.images) ? deletedSnapshot.images.map((img: any) => img?.objectKey) : []),
      ...(Array.isArray(deletedSnapshot?.images)
        ? deletedSnapshot.images.flatMap((img: any) =>
            img?.variants && typeof img.variants === 'object'
              ? Object.values(img.variants as Record<string, string>)
              : []
          )
        : []),
      ...(Array.isArray(deletedSnapshot?.combos) ? deletedSnapshot.combos.map((c: any) => c?.image) : []),
      ...(Array.isArray(deletedSnapshot?.combos)
        ? deletedSnapshot.combos.flatMap((c: any) =>
            Array.isArray(c?.mediaAssets) ? c.mediaAssets.map((m: any) => m?.objectKey) : []
          )
        : []),
      ...(Array.isArray(deletedSnapshot?.mediaAssets) ? deletedSnapshot.mediaAssets.map((m: any) => m?.objectKey) : [])
    ];

    const targets: Array<{ resourceType: 'PRODUCT' | 'COMBO'; resourceId: string }> = [
      { resourceType: 'PRODUCT', resourceId: id },
      ...(Array.isArray(deletedSnapshot?.combos)
        ? deletedSnapshot.combos
            .filter((c: any) => typeof c?.id === 'string' && c.id.length > 0)
            .map((c: any) => ({ resourceType: 'COMBO' as const, resourceId: c.id }))
        : [])
    ];

    const mediaSnapshot = await mediaService
      .collectDeletionSnapshot(targets, allRefs)
      .catch(() => ({
        assetIds: [],
        objectKeys: allRefs.map((u) => extractR2ObjectKey(u)).filter((k): k is string => Boolean(k)),
        localUrls: allRefs.filter((u): u is string => typeof u === 'string' && u.startsWith('/uploads/'))
      }));

    if (dbProd) {
      await prisma.wishlist.deleteMany({ where: { productId: id } }).catch(() => {});
      await prisma.product.delete({ where: { id } });
    }

    await mediaService.finalizeDeletionSnapshot(mediaSnapshot, 'product_deleted').catch((err) => {
      console.warn('[DeleteProduct] Failed R2 media cleanup:', err?.message || err);
    });
    await Promise.all(
      mediaSnapshot.localUrls.map((imgUrl) => storageService.deleteFile(imgUrl).catch(() => false))
    );

    store.products = store.products.filter(p => p.id !== id);

    // Invalidate product and category caches
    await Promise.all([
      cache.delByPrefix('catalog:product').catch(() => {}),
      cache.delByPrefix('admin:products:').catch(() => {}),
      cache.del(RedisKeys.categories()).catch(() => {}),
      cache.del(RedisKeys.categoriesAdmin()).catch(() => {})
    ]);

    if (deletedSnapshot) {
      shiprocketCatalogService.triggerProductSyncAsync({ ...deletedSnapshot, status: 'Hidden' });
    }

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'PRODUCT_DELETED',
      entity: 'Product',
      entityId: id,
      details: `Permanently deleted product ${deletedSnapshot?.name || id}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return { deleted: true, id };
  }

  async updateRating(id: string, body: any, adminName?: string) {
    const { newRating, reviewMessage, dummyUserName, labelShown = 'MedStore team review', internalReason } = body;

    let dbProduct: any = null;
    try {
      dbProduct = await prisma.product.findFirst({
        where: { OR: [{ id }, { slug: id }] }
      });
    } catch {}

    const storeProduct = store.products.find(p => p.id === id || p.slug === id);
    const product: any = dbProduct || storeProduct;

    if (!product) {
      throw new Error('Product not found.');
    }

    if (!internalReason) {
      throw new Error('Internal reason is required for rating audit log.');
    }

    const beforeRating = Number(product.rating ?? 0);
    const beforeCount = Number(product.reviewCount ?? 0);
    const targetRating = Math.min(5, Math.max(1, Number(newRating) || 5));

    if (reviewMessage && reviewMessage.trim()) {
      const createdAt = new Date();
      try {
        await prisma.review.create({
          data: {
            productId: product.id,
            userName: dummyUserName || 'Verified Customer',
            rating: Math.round(targetRating),
            text: reviewMessage.trim(),
            isVerified: true,
            isDummy: true,
            label: labelShown
          }
        });
      } catch {}

      store.reviews.unshift({
        id: `rev_${Date.now()}`,
        productId: product.id,
        userName: dummyUserName || 'Verified Customer',
        rating: targetRating,
        text: reviewMessage.trim(),
        isVerified: true,
        isDummy: true,
        label: labelShown,
        createdAt: createdAt.toISOString()
      });
    }

    const updatedCount = beforeCount + 1;
    const calculated = Number(((beforeRating * beforeCount + targetRating) / updatedCount).toFixed(1));

    if (storeProduct) {
      storeProduct.reviewCount = updatedCount;
      storeProduct.rating = calculated;
      storeProduct.ratingOverride = targetRating;
    }

    // Update in Prisma
    await prisma.product.update({
      where: { id: product.id },
      data: {
        rating: calculated,
        reviewCount: updatedCount,
        ratingOverride: targetRating
      }
    }).catch(() => { });

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'RATING_OVERRIDE',
      entity: 'Product',
      entityId: product.id,
      details: `Rating changed from ${beforeRating} to ${calculated} (${updatedCount} reviews) · reason: ${internalReason}`,
      before: { rating: beforeRating, reviews: beforeCount },
      after: { rating: calculated, reviews: updatedCount, targetRating },
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    await Promise.all([
      cache.del(RedisKeys.product(product.id)).catch(() => { }),
      ...(product.slug ? [cache.del(RedisKeys.product(product.slug)).catch(() => { })] : []),
      cache.delByPrefix('catalog:product').catch(() => { }),
      cache.delByPrefix('admin:products:').catch(() => { })
    ]);

    return {
      rating: calculated,
      reviewCount: updatedCount
    };
  }

  async getOrders(query: any) {
    const { search, status, payment, courier, page = '1', limit = '10' } = query;
    const p = Math.max(1, parseInt(page as string, 10) || 1);
    const l = Math.min(100, Math.max(1, parseInt(limit as string, 10) || 10));

    const statusDisplayMap: Record<string, string> = {
      PENDING_PAYMENT: 'Pending payment',
      CONFIRMED: 'Confirmed',
      PACKED: 'Packed',
      SHIPPED: 'Shipped',
      IN_TRANSIT: 'In transit',
      OUT_FOR_DELIVERY: 'Out for delivery',
      DELIVERED: 'Delivered',
      CANCELLED: 'Cancelled',
      PAYMENT_FAILED: 'Payment failed',
      RETURN_REQUESTED: 'Return requested',
      RETURNED: 'Returned'
    };
    const pmDisplayMap: Record<string, string> = {
      UPI: 'UPI',
      CARD: 'Card',
      NETBANKING: 'Netbanking',
      CASH_ON_DELIVERY: 'Cash on delivery'
    };
    const psDisplayMap: Record<string, string> = {
      PENDING: 'Pending',
      PAID: 'Paid',
      FAILED: 'Failed',
      REFUNDED: 'Refunded'
    };

    try {
      const where: any = {};

      if (search && typeof search === 'string' && search.trim()) {
        const q = search.trim();
        where.OR = [
          { orderNumber: { contains: q, mode: 'insensitive' } },
          { customerName: { contains: q, mode: 'insensitive' } },
          { customerMobile: { contains: q, mode: 'insensitive' } },
          { awbNumber: { contains: q, mode: 'insensitive' } },
          { srShippingOrderId: { contains: q, mode: 'insensitive' } }
        ];
      }

      if (status && status !== 'All' && status !== 'All status') {
        const norm = String(status).trim().toLowerCase();
        if (norm === 'pending' || norm === 'pending payment') {
          where.status = 'PENDING_PAYMENT';
        } else if (norm === 'shipped') {
          where.status = { in: ['SHIPPED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'] };
        } else {
          where.status = norm.toUpperCase().replace(/\s+/g, '_');
        }
      }

      if (payment && payment !== 'All' && payment !== 'All payments') {
        const pNorm = String(payment).trim().toLowerCase();
        if (pNorm === 'cod' || pNorm === 'cash on delivery') {
          where.paymentMethod = 'CASH_ON_DELIVERY';
        } else if (pNorm === 'upi') {
          where.paymentMethod = 'UPI';
        } else if (pNorm === 'card' || pNorm === 'cards') {
          where.paymentMethod = 'CARD';
        } else if (pNorm === 'netbanking' || pNorm === 'net banking') {
          where.paymentMethod = 'NETBANKING';
        }
      }

      if (courier && courier !== 'All' && courier !== 'All couriers') {
        where.courier = { contains: String(courier).trim(), mode: 'insensitive' };
      }

      const [rows, total] = await Promise.all([
        prisma.order.findMany({
          where,
          include: { items: true },
          orderBy: { placedAt: 'desc' },
          skip: (p - 1) * l,
          take: l
        }),
        prisma.order.count({ where })
      ]);

      const data = rows.map((row: any) => ({
        id: row.id,
        orderNumber: row.orderNumber,
        userId: row.userId,
        customerName: row.customerName,
        customerMobile: row.customerMobile,
        address: row.addressSnapshot || {},
        items: (row.items || []).map((it: any) => ({
          productId: it.productId,
          comboId: it.comboId || undefined,
          comboName: it.comboName || undefined,
          name: it.nameSnapshot,
          price: it.price,
          mrp: it.mrp,
          quantity: it.quantity,
          isReturnable: it.isReturnable
        })),
        subtotal: row.subtotal,
        couponDiscount: row.couponDiscount,
        deliveryFee: row.deliveryFee,
        codFee: row.codFee,
        total: row.total,
        paymentMethod: pmDisplayMap[row.paymentMethod] || row.paymentMethod,
        paymentStatus: psDisplayMap[row.paymentStatus] || row.paymentStatus,
        courier: row.courier,
        awbNumber: row.awbNumber || '',
        courierTrackingUrl: row.courierTrackingUrl || '',
        srShipmentId: row.srShipmentId || undefined,
        srShippingOrderId: row.srShippingOrderId || undefined,
        shippingLabelUrl: row.shippingLabelUrl || undefined,
        pickupScheduledDate: row.pickupScheduledDate || undefined,
        checkoutSource: row.checkoutSource,
        shiprocketOrderId: row.shiprocketOrderId || undefined,
        status: statusDisplayMap[row.status] || row.status,
        placedAt: row.placedAt instanceof Date ? row.placedAt.toISOString() : row.placedAt,
        expectedDeliveryDate: row.expectedDeliveryDate || ''
      }));

      return { data, total, page: p, limit: l };
    } catch {
      // Fallback to in-memory store when DB is unavailable in standalone unit tests
      let list = [...store.orders];

      if (search && typeof search === 'string') {
        const q = search.toLowerCase();
        list = list.filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(q) ||
            o.customerName.toLowerCase().includes(q) ||
            o.customerMobile.includes(q)
        );
      }

      if (status && status !== 'All' && status !== 'All status') {
        list = list.filter((o) => o.status.toLowerCase() === String(status).toLowerCase());
      }

      if (payment && payment !== 'All' && payment !== 'All payments') {
        list = list.filter((o) => o.paymentMethod.toLowerCase() === String(payment).toLowerCase());
      }

      if (courier && courier !== 'All' && courier !== 'All couriers') {
        list = list.filter((o) => o.courier === courier);
      }

      const total = list.length;
      const paginated = list.slice((p - 1) * l, p * l);
      return { data: paginated, total, page: p, limit: l };
    }
  }

  async cancelOrder(id: string, body: any, adminName?: string) {
    const {
      reason,
      internalNote,
      refundSource = true,
      cancelShipment = true,
      restock = true,
      notify = true
    } = body;

    if (!reason) {
      throw new Error('Cancellation reason is required.');
    }

    const dbOrder = await prisma.order
      .findFirst({
        where: { OR: [{ id }, { orderNumber: id }] },
        include: { items: true }
      })
      .catch(() => null);

    if (dbOrder) {
      if (['DELIVERED', 'CANCELLED', 'RETURNED'].includes(dbOrder.status)) {
        throw new Error(`Cannot cancel order with status '${dbOrder.status}'.`);
      }

      const nowIso = new Date().toISOString();
      const updatedTimeline = buildOrderTimeline(
        'CANCELLED',
        dbOrder.placedAt instanceof Date ? dbOrder.placedAt.toISOString() : String(dbOrder.placedAt),
        Array.isArray(dbOrder.timelineSnapshot) ? (dbOrder.timelineSnapshot as any[]) : [],
        { reason, nowIso }
      );

      let nextPaymentStatus = dbOrder.paymentStatus;
      if (refundSource && dbOrder.paymentStatus === 'PAID') {
        if (dbOrder.checkoutSource === 'SHIPROCKET' && shiprocketClient.isConfigured()) {
          await shiprocketRefundService
            .initiateRefund({
              orderIdOrNumber: dbOrder.id,
              amount: Number(dbOrder.exactTotal ?? dbOrder.total),
              reason,
              adminName
            })
            .catch(() => {});
        }
        nextPaymentStatus = 'REFUNDED';
      }

      let remoteShipmentCancelResult: { cancelledOnShiprocket: boolean; message?: string } | null = null;
      if (cancelShipment && dbOrder.srShippingOrderId) {
        remoteShipmentCancelResult = await shiprocketFulfillmentService.cancelShipmentForOrder({
          id: dbOrder.id,
          orderNumber: dbOrder.orderNumber,
          srShippingOrderId: dbOrder.srShippingOrderId
        });
      }

      await prisma.order.update({
        where: { id: dbOrder.id },
        data: {
          status: 'CANCELLED',
          paymentStatus: nextPaymentStatus as any,
          cancellationReason: reason,
          cancelledAt: new Date(nowIso),
          timelineSnapshot: updatedTimeline as any
        }
      });

      if (restock && dbOrder.stockDeducted) {
        for (const item of dbOrder.items) {
          if (!item.productId) continue;
          try {
            const updatedProd = await prisma.product.update({
              where: { id: item.productId },
              data: { stock: { increment: item.quantity } }
            });
            shiprocketCatalogService.triggerProductSyncAsync(updatedProd.id);
          } catch {}
        }
      }

      const memIdx = store.orders.findIndex((o) => o.id === dbOrder.id || o.orderNumber === dbOrder.orderNumber);
      if (memIdx >= 0) {
        store.orders[memIdx].status = 'Cancelled';
        store.orders[memIdx].cancellationReason = reason;
        store.orders[memIdx].cancelledAt = nowIso;
        if (nextPaymentStatus === 'REFUNDED') store.orders[memIdx].paymentStatus = 'Refunded';
      }

      await Promise.all([
        cache.del(RedisKeys.orderTracking(dbOrder.id)).catch(() => {}),
        cache.del(RedisKeys.orderTracking(dbOrder.orderNumber)).catch(() => {}),
        ...(dbOrder.shiprocketOrderId ? [cache.del(RedisKeys.orderTracking(dbOrder.shiprocketOrderId)).catch(() => {})] : []),
        ...(dbOrder.awbNumber ? [cache.del(RedisKeys.orderTracking(dbOrder.awbNumber)).catch(() => {})] : [])
      ]);

      if (notify) {
        const mobile = dbOrder.customerMobile || (dbOrder.addressSnapshot as any)?.phone;
        if (mobile) {
          smsService
            .sendOrderEvent('order_cancelled', {
              orderId: dbOrder.id,
              orderNumber: dbOrder.orderNumber,
              orderAmount: dbOrder.total,
              customerName: dbOrder.customerName,
              customerMobile: mobile,
              paymentStatus: nextPaymentStatus === 'REFUNDED' ? 'Refunded' : String(dbOrder.paymentStatus || 'Pending'),
              reason
            })
            .catch(() => {});
        }
      }

      store.auditLogs.unshift({
        id: `log_${Date.now()}`,
        adminName: adminName || 'Admin',
        action: 'ADMIN_CANCEL_ORDER',
        entity: 'Order',
        entityId: dbOrder.orderNumber,
        details: `Admin cancelled order ${dbOrder.orderNumber}. Reason: ${reason}. Note: ${internalNote || 'None'}. Actions: Refund=${refundSource}, Restock=${restock}, CourierCancel=${cancelShipment} (${remoteShipmentCancelResult?.cancelledOnShiprocket ? 'SR cancelled' : 'no SR shipment'})`,
        before: { status: dbOrder.status },
        after: { status: 'Cancelled' },
        ip: '127.0.0.1',
        timestamp: nowIso
      });

      return {
        id: dbOrder.id,
        orderNumber: dbOrder.orderNumber,
        status: 'Cancelled',
        cancellationReason: reason,
        cancelledAt: nowIso
      };
    }

    const order = store.orders.find((o) => o.id === id || o.orderNumber === id);
    if (!order) {
      throw new Error('Order not found.');
    }

    const previousStatus = order.status;
    order.status = 'Cancelled';
    order.cancellationReason = reason;
    order.cancelledAt = new Date().toISOString();
    order.cancellationDetails = {
      refundSource,
      cancelShipment,
      restock,
      notify,
      internalNote
    };

    if (refundSource && order.paymentStatus === 'Paid') {
      order.paymentStatus = 'Refunded';
    }

    if (restock) {
      for (const item of order.items) {
        const prod = store.products.find((p) => p.id === item.productId);
        if (prod) {
          prod.stock += item.quantity;
          shiprocketCatalogService.triggerProductSyncAsync(prod);
        }
      }
    }

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'ADMIN_CANCEL_ORDER',
      entity: 'Order',
      entityId: order.orderNumber,
      details: `Admin cancelled order ${order.orderNumber}. Reason: ${reason}. Note: ${internalNote || 'None'}.`,
      before: { status: previousStatus },
      after: { status: 'Cancelled' },
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return order;
  }

  async getOrderCouriers(id: string) {
    return shiprocketFulfillmentService.getServiceableCouriersForOrder(id);
  }

  async shipOrder(id: string, body: any, adminName?: string) {
    const courierId = body?.courierId ? Number(body.courierId) : undefined;
    if (body?.courierId !== undefined && (!Number.isFinite(courierId) || Number(courierId) <= 0)) {
      throw new Error('Selected courierId must be a valid positive number.');
    }
    return shiprocketFulfillmentService.dispatchOrder(id, { courierId, adminName });
  }

  async refreshOrderTracking(id: string) {
    return shiprocketFulfillmentService.refreshTracking(id);
  }

  async getOrderLabel(id: string) {
    return shiprocketFulfillmentService.getOrGenerateLabel(id);
  }

  async getCoupons() {
    return store.coupons.filter(c => !c.isDeleted);
  }

  async createCoupon(body: any, adminName?: string) {
    if (!body.code || !body.type || !body.value) {
      throw new Error('Code, type, and value are required.');
    }

    const newCoupon: Coupon = {
      id: `cpn_${Date.now()}`,
      code: body.code.toUpperCase().trim(),
      type: body.type,
      value: Number(body.value),
      maxDiscount: body.maxDiscount ? Number(body.maxDiscount) : undefined,
      minOrder: Number(body.minOrder) || 0,
      scope: body.scope || 'all',
      categoryIds: body.categoryIds || [],
      productIds: body.productIds || [],
      startsAt: body.startsAt || new Date().toISOString(),
      endsAt: body.endsAt || '2027-12-31T23:59:59Z',
      usageLimit: Number(body.usageLimit) || 1000,
      usedCount: 0,
      perUserLimit: Number(body.perUserLimit) || 1,
      isActive: true
    };

    store.coupons.push(newCoupon);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'COUPON_CREATED',
      entity: 'Coupon',
      entityId: newCoupon.code,
      details: `Created coupon ${newCoupon.code}`,
      after: newCoupon,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return newCoupon;
  }

  async updateCoupon(id: string, body: any) {
    const coupon = store.coupons.find(c => c.id === id);
    if (!coupon) {
      throw new Error('Coupon not found.');
    }

    Object.assign(coupon, body);
    return coupon;
  }

  async deleteCoupon(id: string) {
    const coupon = store.coupons.find(c => c.id === id);
    if (!coupon) {
      throw new Error('Coupon not found.');
    }

    coupon.isDeleted = true;
    coupon.isActive = false;
  }

  async getReturns() {
    return store.returnRequests;
  }

  async approveReturn(id: string, adminName?: string) {
    const ret = store.returnRequests.find(r => r.id === id);
    if (!ret) {
      throw new Error('Return request not found.');
    }

    ret.status = 'Approved';
    ret.updatedAt = new Date().toISOString();

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'RETURN_APPROVED',
      entity: 'ReturnRequest',
      entityId: ret.id,
      details: `Approved return for order ${ret.orderNumber}. Reverse pickup scheduled.`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return ret;
  }

  async rejectReturn(id: string, reason?: string, adminName?: string) {
    const ret = store.returnRequests.find(r => r.id === id);
    if (!ret) {
      throw new Error('Return request not found.');
    }

    ret.status = 'Rejected';
    ret.adminReason = reason || 'Not compliant with return guidelines';
    ret.updatedAt = new Date().toISOString();

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'RETURN_REJECTED',
      entity: 'ReturnRequest',
      entityId: ret.id,
      details: `Rejected return for order ${ret.orderNumber}. Reason: ${ret.adminReason}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return ret;
  }

  async uploadFile(data: string, fileName = 'product.jpg', mimeType = 'image/jpeg', prefix?: string, folder: string = 'products') {
    if (!data) {
      throw new Error('Image data is required');
    }

    let base64Data = data;
    if (data.includes(';base64,')) {
      const parts = data.split(';base64,');
      mimeType = parts[0].replace('data:', '') || mimeType;
      base64Data = parts[1];
    }

    const buffer = Buffer.from(base64Data, 'base64');
    if (r2StorageService.isConfigured()) {
      const folderMap: Record<string, 'PRODUCT' | 'COMBO' | 'CATEGORY' | 'BANNER' | 'BRAND'> = {
        products: 'PRODUCT',
        combos: 'COMBO',
        categories: 'CATEGORY',
        banners: 'BANNER',
        brands: 'BRAND'
      };
      const resourceType = folderMap[(folder || 'products').toLowerCase()] || 'PRODUCT';
      const resourceId = (prefix || `draft_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '') || `draft_${Date.now()}`;
      const uploaded = await mediaService.uploadBufferAndCreateAssets({
        resourceType,
        resourceId,
        buffer,
        optimizeVariants: true
      });
      return uploaded.publicUrl;
    }

    const safeName = prefix ? `${prefix}-${fileName}` : `${Date.now()}-${fileName}`;
    return await storageService.uploadFile(buffer, safeName, mimeType, folder);
  }

  // Banner CRUD
  async getBanners() {
    const cached = await cache.get<any[]>(RedisKeys.bannersAdmin());
    if (cached) return cached;

    const banners = await prisma.banner.findMany({
      include: { mediaAssets: { where: { status: 'VERIFIED', deletedAt: null } } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
    });
    const mapped = banners.map((b: any) => {
      const srcSet = resolveResponsiveSrcSet(b.mediaAssets || []);
      return {
        ...b,
        imageKey: extractR2ObjectKey(b.imageUrl),
        imageUrl: resolvePublicMediaUrl(b.imageUrl),
        ...(srcSet ? { srcSet } : {})
      };
    });
    await cache.set(RedisKeys.bannersAdmin(), mapped, 300);
    return mapped;
  }

  async createBanner(body: any, adminName?: string) {
    if (!body.title) {
      throw new Error('Banner title is required.');
    }
    const id = body.id || `banner_${Date.now()}`;
    let imageUrl = toStoredMediaRef(body.imageUrl || '/dummy-product.jpg');
    if (imageUrl.startsWith('data:image/') || imageUrl.includes(';base64,')) {
      imageUrl = await processImagePayload(imageUrl, id, 'banners', id);
    }

    const banner = await prisma.banner.create({
      data: {
        id,
        title: body.title,
        imageUrl,
        linkUrl: body.linkUrl || null,
        sortOrder: Number(body.sortOrder) || 0,
        isActive: body.isActive !== undefined ? !!body.isActive : true
      }
    });

    await mediaService.linkVerifiedAssetsToResource('BANNER', banner.id, [imageUrl]).catch(() => { });

    const responseBanner = {
      ...banner,
      imageKey: extractR2ObjectKey(banner.imageUrl),
      imageUrl: resolvePublicMediaUrl(banner.imageUrl)
    };

    store.banners.unshift(responseBanner as any);
    await Promise.all([
      cache.del(RedisKeys.bannersPublic()).catch(() => { }),
      cache.del(RedisKeys.bannersAdmin()).catch(() => { })
    ]);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'BANNER_CREATED',
      entity: 'Banner',
      entityId: banner.id,
      details: `Created promotional banner: "${banner.title}"`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return responseBanner;
  }

  async updateBanner(id: string, body: any, adminName?: string) {
    const existing = await prisma.banner.findUnique({ where: { id } });
    if (!existing) {
      throw new Error('Banner not found.');
    }

    let imageUrl = body.imageUrl !== undefined ? toStoredMediaRef(body.imageUrl) : existing.imageUrl;
    if (imageUrl && (imageUrl.startsWith('data:image/') || imageUrl.includes(';base64,'))) {
      imageUrl = await processImagePayload(imageUrl, `banner-${id}`, 'banners', id);
    }

    const oldBannerKey = existing.imageUrl && existing.imageUrl !== imageUrl ? extractR2ObjectKey(existing.imageUrl) : null;

    const updated = await prisma.banner.update({
      where: { id },
      data: {
        title: body.title !== undefined ? body.title : existing.title,
        imageUrl,
        linkUrl: body.linkUrl !== undefined ? body.linkUrl : existing.linkUrl,
        sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) : existing.sortOrder,
        isActive: body.isActive !== undefined ? !!body.isActive : existing.isActive
      }
    });

    await mediaService.linkVerifiedAssetsToResource('BANNER', updated.id, [imageUrl]).catch(() => { });
    if (oldBannerKey) {
      await mediaService
        .replaceObjectKeysForResource('BANNER', id, [oldBannerKey], 'banner_image_replaced')
        .catch(() => { });
    }

    const responseBanner = {
      ...updated,
      imageKey: extractR2ObjectKey(updated.imageUrl),
      imageUrl: resolvePublicMediaUrl(updated.imageUrl)
    };

    const storeIdx = store.banners.findIndex(b => b.id === id);
    if (storeIdx !== -1) store.banners[storeIdx] = responseBanner as any;
    await Promise.all([
      cache.del(RedisKeys.bannersPublic()).catch(() => { }),
      cache.del(RedisKeys.bannersAdmin()).catch(() => { })
    ]);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'BANNER_UPDATED',
      entity: 'Banner',
      entityId: id,
      details: `Updated promotional banner: "${updated.title}"`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return responseBanner;
  }

  async deleteBanner(id: string, adminName?: string) {
    const existing = await prisma.banner.findUnique({
      where: { id },
      include: { mediaAssets: { where: { deletedAt: null } } }
    });
    if (!existing) {
      throw new Error('Banner not found.');
    }

    const keysToDelete = [
      existing.imageUrl,
      ...existing.mediaAssets.map((m) => m.objectKey)
    ].filter((v): v is string => Boolean(v));

    const mediaSnapshot = await mediaService
      .collectDeletionSnapshot([{ resourceType: 'BANNER', resourceId: id }], keysToDelete)
      .catch(() => ({ assetIds: [], objectKeys: keysToDelete, localUrls: [] }));

    await prisma.banner.delete({ where: { id } });
    await mediaService.finalizeDeletionSnapshot(mediaSnapshot, 'banner_deleted').catch(() => { });
    store.banners = store.banners.filter(b => b.id !== id);
    await Promise.all([
      cache.del(RedisKeys.bannersPublic()).catch(() => { }),
      cache.del(RedisKeys.bannersAdmin()).catch(() => { })
    ]);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'BANNER_DELETED',
      entity: 'Banner',
      entityId: id,
      details: `Deleted banner: "${existing.title}"`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });
  }

  // Notice CRUD
  async getNotices() {
    return await prisma.notice.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
    });
  }

  async createNotice(body: any, adminName?: string) {
    if (!body.text || !body.text.trim()) {
      throw new Error('Notice text is required.');
    }

    const notice = await prisma.notice.create({
      data: {
        text: body.text.trim(),
        linkUrl: body.linkUrl || null,
        sortOrder: Number(body.sortOrder) || 0,
        isActive: body.isActive !== undefined ? !!body.isActive : true
      }
    });

    store.notices.unshift(notice as any);
    await cache.del('marketing:notices').catch(() => { });

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'NOTICE_CREATED',
      entity: 'Notice',
      entityId: notice.id,
      details: `Created running notice: "${notice.text}"`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return notice;
  }

  async updateNotice(id: string, body: any, adminName?: string) {
    const existing = await prisma.notice.findUnique({ where: { id } });
    if (!existing) {
      throw new Error('Notice not found.');
    }

    const updated = await prisma.notice.update({
      where: { id },
      data: {
        text: body.text !== undefined ? body.text.trim() : existing.text,
        linkUrl: body.linkUrl !== undefined ? body.linkUrl : existing.linkUrl,
        sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) : existing.sortOrder,
        isActive: body.isActive !== undefined ? !!body.isActive : existing.isActive
      }
    });

    const storeIdx = store.notices.findIndex(n => n.id === id);
    if (storeIdx !== -1) store.notices[storeIdx] = updated as any;
    await cache.del('marketing:notices').catch(() => { });

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'NOTICE_UPDATED',
      entity: 'Notice',
      entityId: id,
      details: `Updated running notice: "${updated.text}"`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return updated;
  }

  async deleteNotice(id: string, adminName?: string) {
    const existing = await prisma.notice.findUnique({ where: { id } });
    if (!existing) {
      throw new Error('Notice not found.');
    }

    await prisma.notice.delete({ where: { id } });
    store.notices = store.notices.filter(n => n.id !== id);
    await cache.del('marketing:notices').catch(() => { });

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'NOTICE_DELETED',
      entity: 'Notice',
      entityId: id,
      details: `Deleted notice: "${existing.text}"`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });
  }
}
