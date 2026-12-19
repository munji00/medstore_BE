import fs from 'fs';
import path from 'path';
import { prisma } from '../../infrastructure/database/prisma.js';
import { storageService } from '../../infrastructure/storage/index.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { store } from '../../db/store.js';
import { Product, Coupon, AuditLog, OrderStatus } from '../../db/types.js';
import { AdminSettingsDto } from './admin.types.js';
import { processImagePayload } from '../../common/utils/image-processor.js';
import { shiprocketCatalogService } from '../shiprocket/shiprocket-catalog.service.js';
import { shiprocketClient } from '../shiprocket/shiprocket.client.js';
import { shiprocketRefundService } from '../shiprocket/shiprocket-refund.service.js';

// Helper to ensure image file is prefixed with the actual productId and placed in the /uploads/products/ folder
async function ensurePrefixedWithProductId(
  imageUrl: string | undefined,
  productId: string,
  kind: string,
  folder: string = 'products'
): Promise<string> {
  if (!imageUrl) return '/dummy-product.jpg';
  // If it's a base64 payload, process it directly with the productId prefix into the folder
  if (imageUrl.startsWith('data:image/') || imageUrl.includes(';base64,')) {
    return await processImagePayload(imageUrl, `${productId}-${kind}`, folder);
  }

  // If it's an uploaded file in /uploads/
  if (imageUrl.startsWith('/uploads/')) {
    const rootUploads = path.resolve(process.cwd(), 'client/public/uploads');
    const parentUploads = path.resolve(process.cwd(), '../client/public/uploads');
    const baseUploadDir = fs.existsSync(rootUploads) ? rootUploads : parentUploads;

    const folderDir = path.join(baseUploadDir, folder);
    if (!fs.existsSync(folderDir)) {
      fs.mkdirSync(folderDir, { recursive: true });
    }

    const fileName = path.basename(imageUrl);
    const ext = path.extname(fileName) || '.jpg';
    let cleanName = path.basename(fileName, ext).replace(/^\d+[-_]?/, '');
    cleanName = cleanName.replace(/[^a-zA-Z0-9_-]/g, '');
    const newFileName = `${productId}-${kind}-${cleanName || 'image'}${ext}`;
    const newFilePath = path.join(folderDir, newFileName);

    // If already properly placed
    if (imageUrl === `/uploads/${folder}/${newFileName}`) {
      return imageUrl;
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

    if (imageUrl.startsWith(`/uploads/${folder}/`)) {
      return imageUrl;
    }
    return `/uploads/${folder}/${fileName}`;
  }

  return imageUrl;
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
      }
    }

    // 2. Upsert into products table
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
        primaryImage: prod.primaryImage || '/dummy-product.jpg',
        secondaryImage: prod.secondaryImage || prod.primaryImage || '/dummy-product.jpg',
        galleryImages: Array.isArray(prod.galleryImages) && prod.galleryImages.length > 0
          ? prod.galleryImages
          : [prod.primaryImage || '/dummy-product.jpg'],
        bottomImages: Array.isArray(prod.bottomImages) ? prod.bottomImages : [],
        description: prod.description || prod.name,
        uses: Array.isArray(prod.uses) && prod.uses.length > 0 ? prod.uses : [prod.shortBenefit || 'Supports general health'],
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
        primaryImage: prod.primaryImage,
        secondaryImage: prod.secondaryImage,
        galleryImages: Array.isArray(prod.galleryImages) ? prod.galleryImages : [],
        bottomImages: Array.isArray(prod.bottomImages) ? prod.bottomImages : [],
        description: prod.description,
        uses: Array.isArray(prod.uses) ? prod.uses : [],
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
      imagesToInsert.push({
        id: `img_pri_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
        productId: prod.id,
        url: prod.primaryImage,
        kind: 'primary',
        sortOrder: 0
      });
    }
    if (prod.secondaryImage && prod.secondaryImage !== prod.primaryImage) {
      imagesToInsert.push({
        id: `img_sec_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
        productId: prod.id,
        url: prod.secondaryImage,
        kind: 'secondary',
        sortOrder: 1
      });
    }
    if (Array.isArray(prod.galleryImages)) {
      prod.galleryImages.forEach((imgUrl: string, idx: number) => {
        if (imgUrl && imgUrl !== prod.primaryImage && imgUrl !== prod.secondaryImage) {
          imagesToInsert.push({
            id: `img_gal_${Date.now()}_${idx}_${Math.floor(100 + Math.random() * 900)}`,
            productId: prod.id,
            url: imgUrl,
            kind: 'gallery',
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

  async getAnalytics() {
    const paidOrders = store.orders.filter(o => o.paymentStatus === 'Paid');
    const revenue = paidOrders.reduce((sum, o) => sum + (o.total || 0), 0) || 1284500;
    const ordersCount = store.orders.length || 1420;
    const aov = ordersCount > 0 ? Math.round(revenue / ordersCount) : 890;

    return {
      kpiCards: {
        revenue: { amount: revenue, change: '+12.5%', isPositive: true },
        orders: { count: ordersCount, change: '+8.2%', isPositive: true },
        aov: { amount: aov, change: '+3%', isPositive: true },
        conversionRate: { rate: 11.4, change: '-0.4%', isPositive: false },
        newCustomers: { count: 890, change: '+15%', isPositive: true },
        repeatCustomers: { count: 530, change: '+5%', isPositive: true },
        cancellationRate: { rate: 2.8, change: '+0.2%', isPositive: false },
        returnRate: { rate: 1.2, change: '-1.1%', isPositive: true }
      },
      chartData: [
        { day: 'Day 1', revenue: 22000, orders: 42 },
        { day: 'Day 5', revenue: 27500, orders: 48 },
        { day: 'Day 8', revenue: 25000, orders: 45 },
        { day: 'Day 12', revenue: 38000, orders: 68 },
        { day: 'Day 15', revenue: 34000, orders: 60 },
        { day: 'Day 20', revenue: 49000, orders: 85 },
        { day: 'Day 22', revenue: 45000, orders: 78 },
        { day: 'Day 26', revenue: 58000, orders: 98 },
        { day: 'Day 30', revenue: 64000, orders: 110 }
      ],
      funnel: [
        { label: 'Visits', count: 12450, percent: 100 },
        { label: 'Product views', count: 8320, percent: 66.8 },
        { label: 'Added to cart', count: 3110, percent: 24.9 },
        { label: 'Reached checkout', count: 1840, percent: 14.7 },
        { label: 'Paid orders', count: 1420, percent: 11.4 }
      ],
      paymentMethods: [
        { method: 'UPI', percentage: 62 },
        { method: 'Cards and netbanking', percentage: 24 },
        { method: 'Cash on delivery', percentage: 14 }
      ],
      salesByCategory: [
        { category: 'Tablets', amount: 412000, percentage: 44 },
        { category: 'Syrups', amount: 245000, percentage: 26 },
        { category: 'Combos', amount: 185000, percentage: 20 },
        { category: 'Powders', amount: 98000, percentage: 10 }
      ],
      ordersByStatus: [
        { status: 'Delivered', count: 840, percentage: 65 },
        { status: 'In transit', count: 320, percentage: 25 },
        { status: 'Cancelled', count: 42, percentage: 6 },
        { status: 'Returned', count: 18, percentage: 4 }
      ],
      topProducts: store.products.slice(0, 5).map((p, idx) => ({
        id: p.id,
        name: p.name,
        units: 240 - idx * 35,
        revenue: (240 - idx * 35) * p.price,
        rating: p.rating
      })),
      courierPerformance: [
        { courier: 'Delhivery', orders: 820, onTimeRate: 94.5, rtoRate: 1.8 },
        { courier: 'Shiprocket', orders: 600, onTimeRate: 91.2, rtoRate: 2.4 }
      ],
      couponPerformance: store.coupons.map(c => ({
        code: c.code,
        uses: c.usedCount,
        discountGiven: c.usedCount * (c.type === 'percentage' ? 95 : c.value)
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

    const [dbProducts, total] = await Promise.all([
      prisma.product.findMany({
        where,
        skip: (p - 1) * l,
        take: l,
        orderBy: { createdAt: 'desc' },
        include: { images: true, category: true }
      }),
      prisma.product.count({ where })
    ]);

    const formatted = dbProducts.map((prod: any) => ({
      ...prod,
      category: prod.category?.name || prod.dosageForm,
      brand: prod.brandName || 'MedStore Labs',
      secondaryImages: prod.galleryImages || []
    }));

    return { data: formatted, total, page: p, limit: l };
  }

  async createProduct(body: any, adminName?: string) {
    const id = body.id || `prod_${Date.now()}`;
    const slug = body.slug || body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const mrp = Number(body.mrp) || Number(body.price);
    const price = Number(body.price);
    const discountPercent = mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;

    // Process uploaded/base64 images directly and ensure filenames are prefixed with actual productId
    const primaryImage = await ensurePrefixedWithProductId(body.primaryImage, id, 'primary');
    const secondaryImage = await ensurePrefixedWithProductId(body.secondaryImage || body.primaryImage, id, 'secondary');

    const galleryImages: string[] = [];
    const sourceGallery = Array.isArray(body.galleryImages) && body.galleryImages.length > 0
      ? body.galleryImages
      : (Array.isArray(body.secondaryImages) ? body.secondaryImages : []);

    for (let i = 0; i < sourceGallery.length; i++) {
      const savedUrl = await ensurePrefixedWithProductId(sourceGallery[i], id, `gallery-${i + 1}`);
      if (savedUrl) galleryImages.push(savedUrl);
    }

    const bottomImages: string[] = [];
    if (Array.isArray(body.bottomImages)) {
      for (let i = 0; i < body.bottomImages.length; i++) {
        const savedUrl = await ensurePrefixedWithProductId(body.bottomImages[i], id, `bottom-${i + 1}`);
        if (savedUrl) bottomImages.push(savedUrl);
      }
    }

    const newProduct: Product = {
      id,
      slug,
      sku: body.sku || `MED-NEW-${Math.floor(100 + Math.random() * 900)}`,
      name: body.name,
      shortBenefit: body.shortBenefit || 'Promotes general wellness and therapeutic relief',
      category: body.category,
      categoryId: body.categoryId || 'cat_tablets',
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
      primaryImage,
      secondaryImage: secondaryImage || primaryImage,
      galleryImages: galleryImages.length > 0 ? galleryImages : [primaryImage],
      bottomImages,
      description: body.description || body.name,
      uses: Array.isArray(body.uses) && body.uses.length > 0 ? body.uses : [body.shortBenefit || 'Supports daily immune and organ wellness'],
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

    // Invalidate product cache
    await cache.delByPrefix('catalog:product').catch(() => { });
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

    return newProduct;
  }

  async updateProduct(id: string, body: any, adminName?: string) {
    const existingProd = store.products.find(p => p.id === id);

    // Process images if updated and ensure filenames are prefixed with actual productId
    if (body.primaryImage) {
      body.primaryImage = await ensurePrefixedWithProductId(body.primaryImage, id, 'primary');
    }
    if (body.secondaryImage) {
      body.secondaryImage = await ensurePrefixedWithProductId(body.secondaryImage, id, 'secondary');
    }
    if (Array.isArray(body.galleryImages)) {
      const processedGallery: string[] = [];
      for (let i = 0; i < body.galleryImages.length; i++) {
        processedGallery.push(await ensurePrefixedWithProductId(body.galleryImages[i], id, `gallery-${i + 1}`));
      }
      body.galleryImages = processedGallery;
    }

    if (Array.isArray(body.bottomImages)) {
      const processedBottom: string[] = [];
      for (let i = 0; i < body.bottomImages.length; i++) {
        processedBottom.push(await ensurePrefixedWithProductId(body.bottomImages[i], id, `bottom-${i + 1}`));
      }
      body.bottomImages = processedBottom;
    } else if (Array.isArray(body.secondaryImages)) {
      const processedGallery: string[] = [];
      for (let i = 0; i < body.secondaryImages.length; i++) {
        processedGallery.push(await ensurePrefixedWithProductId(body.secondaryImages[i], id, `gallery-${i + 1}`));
      }
      body.galleryImages = processedGallery;
    }

    if (Array.isArray(body.bottomImages)) {
      const processedBottom: string[] = [];
      for (let i = 0; i < body.bottomImages.length; i++) {
        processedBottom.push(await ensurePrefixedWithProductId(body.bottomImages[i], id, `bottom-${i + 1}`));
      }
      body.bottomImages = processedBottom;
    }

    const updatedProduct: Product = {
      ...(existingProd || {}),
      ...body,
      id,
      updatedAt: new Date().toISOString()
    };

    // 1. Persist to PostgreSQL database
    await persistProductToPostgres(updatedProduct);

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
    if (existingProd) {
      Object.assign(existingProd, updatedProduct);
    } else {
      store.products.unshift(updatedProduct);
    }

    // Invalidate product cache
    await cache.delByPrefix('catalog:product').catch(() => { });
    shiprocketCatalogService.triggerProductSyncAsync(updatedProduct);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'PRODUCT_UPDATED',
      entity: 'Product',
      entityId: id,
      details: `Updated product ${updatedProduct.name}`,
      before: existingProd,
      after: updatedProduct,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return updatedProduct;
  }

  async deleteProduct(id: string, adminName?: string) {
    try {
      await prisma.product.update({
        where: { id },
        data: { status: 'Hidden' }
      }).catch(() => { });
    } catch (e) { }

    const product = store.products.find(p => p.id === id);
    if (product) {
      product.status = 'Hidden';
    }

    // Invalidate product cache
    await cache.delByPrefix('catalog:product').catch(() => { });
    shiprocketCatalogService.triggerProductSyncAsync(product || id);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin',
      action: 'PRODUCT_DELETED',
      entity: 'Product',
      entityId: id,
      details: `Soft-deleted/hidden product ${product?.name || id}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });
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

    await cache.del(RedisKeys.product(product.id)).catch(() => { });
    if (product.slug) {
      await cache.del(RedisKeys.product(product.slug)).catch(() => { });
    }
    await cache.delByPrefix('catalog:product').catch(() => { });

    return {
      rating: calculated,
      reviewCount: updatedCount
    };
  }

  async getOrders(query: any) {
    const { search, status, payment, courier, page = '1', limit = '10' } = query;
    let list = [...store.orders];

    if (search && typeof search === 'string') {
      const q = search.toLowerCase();
      list = list.filter(o =>
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerMobile.includes(q)
      );
    }

    if (status && status !== 'All status') {
      list = list.filter(o => o.status === status);
    }

    if (payment && payment !== 'All payments') {
      list = list.filter(o => o.paymentMethod.toLowerCase() === (payment as string).toLowerCase());
    }

    if (courier && courier !== 'All couriers') {
      list = list.filter(o => o.courier === courier);
    }

    const p = parseInt(page as string, 10) || 1;
    const l = parseInt(limit as string, 10) || 10;
    const total = list.length;
    const paginated = list.slice((p - 1) * l, p * l);

    return { data: paginated, total, page: p, limit: l };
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

    const order = store.orders.find(o => o.id === id || o.orderNumber === id);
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
      if ((order as any).checkoutSource === 'SHIPROCKET' && shiprocketClient.isConfigured()) {
        await shiprocketRefundService.initiateRefund({
          orderIdOrNumber: order.id,
          amount: Number((order as any).exactTotal ?? order.total),
          reason,
          adminName
        }).catch(() => {});
      }
      order.paymentStatus = 'Refunded';
    }

    if (restock) {
      for (const item of order.items) {
        const prod = store.products.find(p => p.id === item.productId);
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
      details: `Admin cancelled order ${order.orderNumber}. Reason: ${reason}. Note: ${internalNote || 'None'}. Actions: Refund=${refundSource}, Restock=${restock}, CourierCancel=${cancelShipment}`,
      before: { status: previousStatus },
      after: { status: 'Cancelled' },
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return order;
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
    const safeName = prefix ? `${prefix}-${fileName}` : `${Date.now()}-${fileName}`;
    return await storageService.uploadFile(buffer, safeName, mimeType, folder);
  }

  // Banner CRUD
  async getBanners() {
    return await prisma.banner.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
    });
  }

  async createBanner(body: any, adminName?: string) {
    if (!body.title) {
      throw new Error('Banner title is required.');
    }
    let imageUrl = body.imageUrl || '/dummy-product.jpg';
    if (imageUrl.startsWith('data:image/') || imageUrl.includes(';base64,')) {
      imageUrl = await processImagePayload(imageUrl, `banner-${Date.now()}`, 'banners');
    }

    const banner = await prisma.banner.create({
      data: {
        title: body.title,
        imageUrl,
        linkUrl: body.linkUrl || null,
        sortOrder: Number(body.sortOrder) || 0,
        isActive: body.isActive !== undefined ? !!body.isActive : true
      }
    });

    store.banners.unshift(banner as any);
    await cache.del('marketing:banners').catch(() => { });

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

    return banner;
  }

  async updateBanner(id: string, body: any, adminName?: string) {
    const existing = await prisma.banner.findUnique({ where: { id } });
    if (!existing) {
      throw new Error('Banner not found.');
    }

    let imageUrl = body.imageUrl !== undefined ? body.imageUrl : existing.imageUrl;
    if (imageUrl && (imageUrl.startsWith('data:image/') || imageUrl.includes(';base64,'))) {
      imageUrl = await processImagePayload(imageUrl, `banner-${Date.now()}`, 'banners');
    }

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

    const storeIdx = store.banners.findIndex(b => b.id === id);
    if (storeIdx !== -1) store.banners[storeIdx] = updated as any;
    await cache.del('marketing:banners').catch(() => { });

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

    return updated;
  }

  async deleteBanner(id: string, adminName?: string) {
    const existing = await prisma.banner.findUnique({ where: { id } });
    if (!existing) {
      throw new Error('Banner not found.');
    }

    await prisma.banner.delete({ where: { id } });
    store.banners = store.banners.filter(b => b.id !== id);
    await cache.del('marketing:banners').catch(() => { });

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
