import { Router } from 'express';
import { AdminController } from './admin.controller.js';
import { CategoryController } from '../categories/category.controller.js';
import { ComboController } from '../combos/combo.controller.js';
import { BrandController } from '../brands/brand.controller.js';
import { shiprocketController } from '../shiprocket/shiprocket.controller.js';
import mediaRoutes from '../media/media.routes.js';
import { requireAdminAuth } from '../../common/middleware/admin-auth.middleware.js';

const router = Router();
const controller = new AdminController();
const categoryController = new CategoryController();
const comboController = new ComboController();
const brandController = new BrandController();

// Auth
router.post('/login', controller.login);

// Settings & Audit
router.get('/settings', controller.getSettings);
router.put('/settings', controller.updateSettings);
router.patch('/settings', controller.updateSettings);
router.get('/audit-logs', controller.getAuditLogs);

// Analytics
router.get('/analytics', controller.getAnalytics);

// Product Catalog CRUD & CSV
router.get('/products', controller.getProducts);
router.post('/products', controller.createProduct);
router.put('/products/:id', controller.updateProduct);
router.delete('/products/:id', controller.deleteProduct);
router.patch('/products/:id/rating', controller.updateRating);
router.get('/products/export-csv', controller.exportCsv);
router.post('/products/import-csv', controller.importCsv);

// Orders (authenticated admin only)
router.get('/orders', requireAdminAuth, controller.getOrders);
router.post('/orders/:id/cancel', requireAdminAuth, controller.cancelOrder);
router.get('/orders/:id/couriers', requireAdminAuth, controller.getOrderCouriers);
router.post('/orders/:id/ship', requireAdminAuth, controller.shipOrder);
router.post('/orders/:id/tracking/refresh', requireAdminAuth, controller.refreshOrderTracking);
router.get('/orders/:id/label', requireAdminAuth, controller.getOrderLabel);

// Coupons
router.get('/coupons', controller.getCoupons);
router.post('/coupons', controller.createCoupon);
router.put('/coupons/:id', controller.updateCoupon);
router.delete('/coupons/:id', controller.deleteCoupon);

// Returns
router.get('/returns', controller.getReturns);
router.post('/returns/:id/approve', controller.approveReturn);
router.post('/returns/:id/reject', controller.rejectReturn);

// Banners
router.get('/banners', controller.getBanners);
router.post('/banners', controller.createBanner);
router.put('/banners/:id', controller.updateBanner);
router.delete('/banners/:id', controller.deleteBanner);

// Notices
router.get('/notices', controller.getNotices);
router.post('/notices', controller.createNotice);
router.put('/notices/:id', controller.updateNotice);
router.delete('/notices/:id', controller.deleteNotice);

// Categories
router.get('/categories', categoryController.getAll);
router.get('/categories/:id', categoryController.getById);
router.post('/categories', categoryController.create);
router.put('/categories/:id', categoryController.update);
router.delete('/categories/:id', categoryController.delete);

// Combos
router.get('/combos', comboController.getAll);
router.get('/combos/:id', comboController.getById);
router.post('/combos', comboController.create);
router.put('/combos/:id', comboController.update);
router.delete('/combos/:id', comboController.delete);

// Brands
router.get('/brands', brandController.getAll);
router.get('/brands/:id', brandController.getById);
router.post('/brands', requireAdminAuth, brandController.create);
router.put('/brands/:id', requireAdminAuth, brandController.update);
router.delete('/brands/:id', requireAdminAuth, brandController.delete);

// Cloudflare R2 Media Upload & Management (Admin Auth + Role Guarded)
router.use('/media', mediaRoutes);

// Shiprocket Checkout Admin Sync, Order Verification & Refunds
router.post('/shiprocket/sync-product/:id', shiprocketController.adminSyncProduct);
router.post('/shiprocket/sync-collection/:id', shiprocketController.adminSyncCollection);
router.get('/shiprocket/orders/:orderId', shiprocketController.adminGetRemoteOrderDetails);
router.post('/shiprocket/orders/reconcile', shiprocketController.adminReconcileOrders);
router.post('/shiprocket/refunds/initiate', shiprocketController.adminInitiateRefund);
router.get('/shiprocket/refunds/reports', shiprocketController.adminRefundReports);

// Generic upload fallback (now backed by R2 + Sharp when configured)
router.post('/upload', requireAdminAuth, controller.upload);

export default router;
