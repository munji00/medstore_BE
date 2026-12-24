import { Router } from 'express';
import { prisma } from '../infrastructure/database/prisma.js';
import { cache } from '../infrastructure/redis/cache.js';
import { resolvePublicMediaUrl, resolveResponsiveSrcSet } from '../infrastructure/storage/media-url.js';
import authRoutes from '../modules/auth/auth.routes.js';
import userRoutes from '../modules/users/user.routes.js';
import productRoutes from '../modules/products/product.routes.js';
import categoryRoutes from '../modules/categories/category.routes.js';
import brandRoutes from '../modules/brands/brand.routes.js';
import variantRoutes from '../modules/product-variants/variant.routes.js';
import imageRoutes from '../modules/product-images/image.routes.js';
import inventoryRoutes from '../modules/inventory/inventory.routes.js';
import pricingRoutes from '../modules/pricing/pricing.routes.js';
import cartRoutes from '../modules/cart/cart.routes.js';
import wishlistRoutes from '../modules/wishlist/wishlist.routes.js';
import addressRoutes from '../modules/addresses/address.routes.js';
import shippingRoutes from '../modules/shipping/shipping.routes.js';
import couponRoutes from '../modules/coupons/coupon.routes.js';
import checkoutRoutes from '../modules/checkout/checkout.routes.js';
import orderRoutes from '../modules/orders/order.routes.js';
import paymentRoutes from '../modules/payments/payment.routes.js';
import refundRoutes from '../modules/refunds/refund.routes.js';
import reviewRoutes from '../modules/reviews/review.routes.js';
import notificationRoutes from '../modules/notifications/notification.routes.js';
import otpRoutes from '../modules/otp/otp.routes.js';
import searchRoutes from '../modules/search/search.routes.js';
import { comboRoutes } from '../modules/combos/combo.routes.js';
import adminRoutes from '../modules/admin/admin.routes.js';
import analyticsRoutes from '../modules/analytics/analytics.routes.js';
import shiprocketRoutes from '../modules/shiprocket/shiprocket.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/products', productRoutes);
router.use('/categories', categoryRoutes);
router.use('/brands', brandRoutes);
router.use('/product-variants', variantRoutes);
router.use('/product-images', imageRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/pricing', pricingRoutes);
router.use('/cart', cartRoutes);
router.use('/wishlist', wishlistRoutes);
router.use('/addresses', addressRoutes);
router.use('/me/addresses', addressRoutes);
router.use('/shipping', shippingRoutes);
router.use('/coupons', couponRoutes);
router.use('/checkout', checkoutRoutes);
router.use('/orders', orderRoutes);
router.use('/payments', paymentRoutes);
router.use('/refunds', refundRoutes);
router.use('/returns', refundRoutes); // Alias for returns
router.use('/reviews', reviewRoutes);
router.use('/notifications', notificationRoutes);
router.use('/otp', otpRoutes);
router.use('/search', searchRoutes);
router.use('/combos', comboRoutes);
router.use('/admin', adminRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/shiprocket', shiprocketRoutes);

// Public Marketing Banners & Notices
router.get('/banners', async (_req, res) => {
  try {
    const cached = await cache.get<any[]>('marketing:banners');
    if (cached) {
      const rehydrated = cached.map((b: any) => ({
        ...b,
        imageUrl: resolvePublicMediaUrl(b.imageKey || b.imageUrl)
      }));
      return res.json({ success: true, data: rehydrated });
    }

    const banners = await prisma.banner.findMany({
      where: { isActive: true },
      include: { mediaAssets: { where: { status: 'VERIFIED', deletedAt: null } } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
    });
    const mapped = banners.map((b: any) => {
      const srcSet = resolveResponsiveSrcSet(b.mediaAssets || []);
      return {
        ...b,
        imageKey: b.imageUrl,
        imageUrl: resolvePublicMediaUrl(b.imageUrl),
        ...(srcSet ? { srcSet } : {})
      };
    });
    await cache.set('marketing:banners', mapped, 300);
    return res.json({ success: true, data: mapped });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/notices', async (_req, res) => {
  try {
    const cached = await cache.get<any[]>('marketing:notices');
    if (cached) return res.json({ success: true, data: cached });

    const notices = await prisma.notice.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
    });
    await cache.set('marketing:notices', notices, 300);
    return res.json({ success: true, data: notices });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
