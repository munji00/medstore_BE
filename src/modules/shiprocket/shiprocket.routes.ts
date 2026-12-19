import { Router } from 'express';
import { shiprocketController } from './shiprocket.controller.js';
import { rateLimitMiddleware } from '../../common/middleware/rate-limit.middleware.js';

/**
 * Root-mounted Catalog Routes:
 * GET /catalog/products
 * GET /catalog/collections
 * GET /catalog/collection-products
 */
export const shiprocketCatalogRouter = Router();
shiprocketCatalogRouter.get('/products', rateLimitMiddleware(120, 60000), shiprocketController.catalogProducts);
shiprocketCatalogRouter.get('/collections', rateLimitMiddleware(120, 60000), shiprocketController.catalogCollections);
shiprocketCatalogRouter.get('/collection-products', rateLimitMiddleware(120, 60000), shiprocketController.catalogCollectionProducts);

/**
 * Root-mounted Webhook Route:
 * POST /webhooks/shiprocket
 */
export const shiprocketWebhookRouter = Router();
shiprocketWebhookRouter.post('/', rateLimitMiddleware(240, 60000), shiprocketController.orderWebhook);

/**
 * Versioned API Routes mounted at /api/v1/shiprocket:
 */
const shiprocketApiRouter = Router();
shiprocketApiRouter.get('/config', shiprocketController.getPublicConfig);
shiprocketApiRouter.post('/checkout-token', rateLimitMiddleware(60, 60000), shiprocketController.createCheckoutToken);
shiprocketApiRouter.get('/orders/verify', rateLimitMiddleware(60, 60000), shiprocketController.verifyRedirectOrder);

// Also mirror catalog & webhook paths under /api/v1/shiprocket for convenience
shiprocketApiRouter.use('/catalog', shiprocketCatalogRouter);
shiprocketApiRouter.post('/webhook', shiprocketController.orderWebhook);

export default shiprocketApiRouter;
