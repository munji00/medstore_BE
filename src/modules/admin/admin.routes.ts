import { Router } from 'express';
import { AdminController } from './admin.controller.js';

const router = Router();
const controller = new AdminController();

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

// Orders
router.get('/orders', controller.getOrders);
router.post('/orders/:id/cancel', controller.cancelOrder);

// Coupons
router.get('/coupons', controller.getCoupons);
router.post('/coupons', controller.createCoupon);
router.put('/coupons/:id', controller.updateCoupon);
router.delete('/coupons/:id', controller.deleteCoupon);

// Returns
router.get('/returns', controller.getReturns);
router.post('/returns/:id/approve', controller.approveReturn);
router.post('/returns/:id/reject', controller.rejectReturn);

// Generic upload fallback
router.post('/upload', controller.upload);

export default router;
