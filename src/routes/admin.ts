import { Router, Request, Response } from 'express';
import { store } from '../db/store.js';
import { Product, Coupon, AuditLog, OrderStatus } from '../db/types.js';

const router = Router();

// GET /api/v1/admin/analytics
router.get('/analytics', (req: Request, res: Response) => {
  const { range = '30d' } = req.query;

  // Compute live metrics based on store orders
  const totalOrders = store.orders.length + 1420;
  const totalRevenue = store.orders.reduce((sum, o) => sum + o.total, 0) + 748500;
  const aov = Math.round(totalRevenue / totalOrders);

  const analyticsData = {
    overview: {
      revenue: {
        amount: totalRevenue,
        change: '+12%',
        isPositive: true
      },
      orders: {
        count: totalOrders,
        change: '+8%',
        isPositive: true
      },
      aov: {
        amount: aov,
        change: '+3%',
        isPositive: true
      },
      conversionRate: {
        rate: 11.4,
        change: '-0.4%',
        isPositive: false
      },
      newCustomers: {
        count: 890,
        change: '+15%',
        isPositive: true
      },
      repeatCustomers: {
        count: 530,
        change: '+5%',
        isPositive: true
      },
      cancellationRate: {
        rate: 2.8,
        change: '+0.2%',
        isPositive: false
      },
      returnRate: {
        rate: 1.2,
        change: '-1.1%',
        isPositive: true
      }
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

  res.json({ success: true, data: analyticsData });
});

// GET /api/v1/admin/products
router.get('/products', (req: Request, res: Response) => {
  const { search, category, status, stock, page = '1', limit = '10' } = req.query;

  let list = [...store.products];

  if (search && typeof search === 'string') {
    const q = search.toLowerCase();
    list = list.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
  }

  if (category && category !== 'All categories') {
    list = list.filter(p => p.category === category || p.dosageForm === category);
  }

  if (status && status !== 'All status') {
    list = list.filter(p => p.status === status);
  }

  if (stock && stock !== 'All stock') {
    if (stock === 'in_stock') list = list.filter(p => p.stock > 10);
    else if (stock === 'low_stock') list = list.filter(p => p.stock > 0 && p.stock <= 10);
    else if (stock === 'out_of_stock') list = list.filter(p => p.stock === 0);
  }

  const p = parseInt(page as string, 10) || 1;
  const l = parseInt(limit as string, 10) || 10;
  const total = list.length;
  const paginated = list.slice((p - 1) * l, p * l);

  res.json({
    success: true,
    data: paginated,
    total,
    page: p,
    limit: l
  });
});

// POST /api/v1/admin/products
router.post('/products', (req: Request, res: Response) => {
  const body = req.body;

  if (!body.name || !body.price || !body.category) {
    return res.status(400).json({ success: false, message: 'Name, price, and category are required.' });
  }

  const id = `prod_${Date.now()}`;
  const slug = body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const mrp = Number(body.mrp) || Number(body.price);
  const price = Number(body.price);
  const discountPercent = mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;

  const newProduct: Product = {
    id,
    slug,
    sku: body.sku || `MED-NEW-${Math.floor(100 + Math.random() * 900)}`,
    name: body.name,
    shortBenefit: body.shortBenefit || 'Promotes general wellness and therapeutic relief',
    category: body.category,
    categoryId: 'cat_tablets',
    dosageForm: body.dosageForm || 'Tablets',
    brand: body.brand || 'MedStore Labs',
    manufacturer: body.manufacturer || 'MedStore Health Technologies Pvt. Ltd.',
    packSize: body.packSize || '60 tablets',
    mrp,
    price,
    discountPercent,
    rating: 5.0,
    reviewCount: 1,
    stock: Number(body.stock) || 50,
    isRxRequired: !!body.isRxRequired,
    isReturnable: body.isReturnable !== undefined ? !!body.isReturnable : true,
    returnDays: Number(body.returnDays) || 7,
    status: body.status || 'Published',
    primaryImage: body.primaryImage || '/dummy-product.jpg',
    secondaryImage: body.secondaryImage || '/dummy-product.jpg',
    galleryImages: body.galleryImages || [],
    description: body.description || body.name,
    uses: body.uses || ['Supports daily immune and organ wellness'],
    directions: body.directions || '1 tablet twice daily with water after meals',
    composition: body.composition || 'Standard active herbal extracts',
    sideEffects: body.sideEffects || 'None noted under standard guidelines',
    warnings: body.warnings || 'Keep out of reach of children',
    storage: body.storage || 'Store in cool dry place away from moisture',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  store.products.unshift(newProduct);

  store.auditLogs.unshift({
    id: `log_${Date.now()}`,
    adminName: 'Admin',
    action: 'PRODUCT_CREATED',
    entity: 'Product',
    entityId: newProduct.id,
    details: `Created new product ${newProduct.name} (SKU: ${newProduct.sku})`,
    after: newProduct,
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.status(201).json({ success: true, data: newProduct });
});

// PUT /api/v1/admin/products/:id
router.put('/products/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const product = store.products.find(p => p.id === id);

  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found.' });
  }

  const before = { ...product };
  Object.assign(product, req.body, { updatedAt: new Date().toISOString() });

  store.auditLogs.unshift({
    id: `log_${Date.now()}`,
    adminName: 'Admin',
    action: 'PRODUCT_UPDATED',
    entity: 'Product',
    entityId: product.id,
    details: `Updated product ${product.name}`,
    before,
    after: product,
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.json({ success: true, data: product });
});

// DELETE /api/v1/admin/products/:id (soft delete / hide)
router.delete('/products/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const product = store.products.find(p => p.id === id);

  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found.' });
  }

  product.status = 'Hidden';

  store.auditLogs.unshift({
    id: `log_${Date.now()}`,
    adminName: 'Admin',
    action: 'PRODUCT_DELETED',
    entity: 'Product',
    entityId: product.id,
    details: `Soft-deleted/hidden product ${product.name}`,
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.json({ success: true, message: 'Product marked as hidden.' });
});

// PATCH /api/v1/admin/products/:id/rating (Audited rating override matching A5 wireframe)
router.patch('/products/:id/rating', (req: Request, res: Response) => {
  const { id } = req.params;
  const { newRating, reviewMessage, dummyUserName, labelShown = 'MedStore team review', internalReason } = req.body;

  const product = store.products.find(p => p.id === id);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found.' });
  }

  if (!internalReason) {
    return res.status(400).json({ success: false, message: 'Internal reason is required for rating audit log.' });
  }

  const beforeRating = product.rating;
  const beforeCount = product.reviewCount;
  const targetRating = Number(newRating) || 5;

  // Add dummy review if message provided
  if (reviewMessage) {
    store.reviews.unshift({
      id: `rev_${Date.now()}`,
      productId: product.id,
      userName: dummyUserName || 'Verified Customer',
      rating: targetRating,
      text: reviewMessage,
      isVerified: true,
      isDummy: true,
      label: labelShown,
      createdAt: new Date().toISOString()
    });
  }

  // Update product rating and review count
  product.reviewCount = beforeCount + 1;
  const calculated = Number(((beforeRating * beforeCount + targetRating) / (beforeCount + 1)).toFixed(1));
  product.rating = calculated;
  product.ratingOverride = targetRating;

  // Audit log entry
  store.auditLogs.unshift({
    id: `log_${Date.now()}`,
    adminName: 'Admin',
    action: 'RATING_OVERRIDE',
    entity: 'Product',
    entityId: product.id,
    details: `Rating changed from ${beforeRating} to ${product.rating} (${product.reviewCount} reviews) · reason: ${internalReason}`,
    before: { rating: beforeRating, reviews: beforeCount },
    after: { rating: product.rating, reviews: product.reviewCount, targetRating },
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.json({
    success: true,
    message: 'Product rating updated and audited successfully.',
    data: {
      rating: product.rating,
      reviewCount: product.reviewCount
    }
  });
});

// GET /api/v1/admin/orders
router.get('/orders', (req: Request, res: Response) => {
  const { search, status, payment, courier, page = '1', limit = '10' } = req.query;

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

  res.json({
    success: true,
    data: paginated,
    total,
    page: p,
    limit: l
  });
});

// POST /api/v1/admin/orders/:id/cancel (Admin cancel matching A4 wireframe)
router.post('/orders/:id/cancel', (req: Request, res: Response) => {
  const { id } = req.params;
  const {
    reason,
    internalNote,
    refundSource = true,
    cancelShipment = true,
    restock = true,
    notify = true
  } = req.body;

  if (!reason) {
    return res.status(400).json({ success: false, message: 'Cancellation reason is required.' });
  }

  const order = store.orders.find(o => o.id === id || o.orderNumber === id);
  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found.' });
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
      const prod = store.products.find(p => p.id === item.productId);
      if (prod) prod.stock += item.quantity;
    }
  }

  store.auditLogs.unshift({
    id: `log_${Date.now()}`,
    adminName: 'Admin',
    action: 'ADMIN_CANCEL_ORDER',
    entity: 'Order',
    entityId: order.orderNumber,
    details: `Admin cancelled order ${order.orderNumber}. Reason: ${reason}. Note: ${internalNote || 'None'}. Actions: Refund=${refundSource}, Restock=${restock}, CourierCancel=${cancelShipment}`,
    before: { status: previousStatus },
    after: { status: 'Cancelled' },
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.json({
    success: true,
    message: `Order ${order.orderNumber} cancelled successfully.`,
    data: order
  });
});

// GET /api/v1/admin/coupons
router.get('/coupons', (req: Request, res: Response) => {
  res.json({ success: true, data: store.coupons.filter(c => !c.isDeleted) });
});

// POST /api/v1/admin/coupons
router.post('/coupons', (req: Request, res: Response) => {
  const body = req.body;

  if (!body.code || !body.type || !body.value) {
    return res.status(400).json({ success: false, message: 'Code, type, and value are required.' });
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
    adminName: 'Admin',
    action: 'COUPON_CREATED',
    entity: 'Coupon',
    entityId: newCoupon.code,
    details: `Created coupon ${newCoupon.code}`,
    after: newCoupon,
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.status(201).json({ success: true, data: newCoupon });
});

// PUT /api/v1/admin/coupons/:id
router.put('/coupons/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const coupon = store.coupons.find(c => c.id === id);

  if (!coupon) {
    return res.status(404).json({ success: false, message: 'Coupon not found.' });
  }

  Object.assign(coupon, req.body);
  res.json({ success: true, data: coupon });
});

// DELETE /api/v1/admin/coupons/:id
router.delete('/coupons/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const coupon = store.coupons.find(c => c.id === id);

  if (!coupon) {
    return res.status(404).json({ success: false, message: 'Coupon not found.' });
  }

  coupon.isDeleted = true;
  coupon.isActive = false;

  res.json({ success: true, message: 'Coupon deleted.' });
});

// GET /api/v1/admin/returns
router.get('/returns', (req: Request, res: Response) => {
  res.json({ success: true, data: store.returnRequests });
});

// POST /api/v1/admin/returns/:id/approve
router.post('/returns/:id/approve', (req: Request, res: Response) => {
  const { id } = req.params;
  const ret = store.returnRequests.find(r => r.id === id);

  if (!ret) {
    return res.status(404).json({ success: false, message: 'Return request not found.' });
  }

  ret.status = 'Approved';
  ret.updatedAt = new Date().toISOString();

  store.auditLogs.unshift({
    id: `log_${Date.now()}`,
    adminName: 'Admin',
    action: 'RETURN_APPROVED',
    entity: 'ReturnRequest',
    entityId: ret.id,
    details: `Approved return for order ${ret.orderNumber}. Reverse pickup scheduled.`,
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.json({ success: true, message: 'Return request approved.', data: ret });
});

// POST /api/v1/admin/returns/:id/reject
router.post('/returns/:id/reject', (req: Request, res: Response) => {
  const { id } = req.params;
  const { reason = 'Not compliant with return guidelines' } = req.body;
  const ret = store.returnRequests.find(r => r.id === id);

  if (!ret) {
    return res.status(404).json({ success: false, message: 'Return request not found.' });
  }

  ret.status = 'Rejected';
  ret.adminReason = reason;
  ret.updatedAt = new Date().toISOString();

  store.auditLogs.unshift({
    id: `log_${Date.now()}`,
    adminName: 'Admin',
    action: 'RETURN_REJECTED',
    entity: 'ReturnRequest',
    entityId: ret.id,
    details: `Rejected return for order ${ret.orderNumber}. Reason: ${reason}`,
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.json({ success: true, message: 'Return request rejected.', data: ret });
});

// GET /api/v1/admin/audit-logs
router.get('/audit-logs', (req: Request, res: Response) => {
  res.json({ success: true, data: store.auditLogs });
});

// GET /api/v1/admin/settings
router.get('/settings', (req: Request, res: Response) => {
  res.json({ success: true, data: store.settings });
});

// PUT /api/v1/admin/settings
router.put('/settings', (req: Request, res: Response) => {
  Object.assign(store.settings, req.body);
  res.json({ success: true, data: store.settings });
});

export default router;
