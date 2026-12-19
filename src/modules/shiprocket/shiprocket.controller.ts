import { Request, Response } from 'express';
import { ApiResponse } from '../../common/utils/api-response.js';
import { handleError } from '../../common/errors/error.handler.js';
import { ENV } from '../../config/env.js';
import { shiprocketClient } from './shiprocket.client.js';
import { shiprocketCatalogService } from './shiprocket-catalog.service.js';
import { shiprocketCheckoutService } from './shiprocket-checkout.service.js';
import { shiprocketOrderService } from './shiprocket-order.service.js';
import { shiprocketWebhookService } from './shiprocket-webhook.service.js';
import { shiprocketRefundService } from './shiprocket-refund.service.js';

export class ShiprocketController {
  /**
   * 1a. GET /catalog/products?page&limit
   * Exact Shiprocket catalog response shape: { data: { total, products } }
   */
  catalogProducts = async (req: Request, res: Response) => {
    try {
      const page = parseInt(String(req.query.page || '1'), 10) || 1;
      const limit = parseInt(String(req.query.limit || '100'), 10) || 100;
      const data = await shiprocketCatalogService.getPaginatedProducts(page, limit);
      return res.status(200).json({ data });
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * 1b. GET /catalog/collections?page&limit
   * Exact Shiprocket collections response shape: { data: { total, collections } }
   */
  catalogCollections = async (req: Request, res: Response) => {
    try {
      const page = parseInt(String(req.query.page || '1'), 10) || 1;
      const limit = parseInt(String(req.query.limit || '100'), 10) || 100;
      const data = await shiprocketCatalogService.getPaginatedCollections(page, limit);
      return res.status(200).json({ data });
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * 1c. GET /catalog/collection-products?collection_id&page&limit
   * Exact Shiprocket collection-products response shape: { data: { total, products } }
   */
  catalogCollectionProducts = async (req: Request, res: Response) => {
    try {
      const collectionId = String(req.query.collection_id || '');
      if (!collectionId) {
        return res.status(400).json({ success: false, message: 'collection_id query parameter is required' });
      }
      const page = parseInt(String(req.query.page || '1'), 10) || 1;
      const limit = parseInt(String(req.query.limit || '100'), 10) || 100;
      const data = await shiprocketCatalogService.getCollectionProducts(collectionId, page, limit);
      return res.status(200).json({ data });
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * 3. POST /api/v1/shiprocket/checkout-token
   * Generates a Shiprocket Checkout token strictly from server cart / DB state.
   */
  createCheckoutToken = async (req: Request, res: Response) => {
    try {
      const cartId = (req.headers['x-cart-id'] as string) || req.body?.cartId || 'guest_default';
      const userId = (req as any).user?.id || (req.headers['x-user-id'] as string) || undefined;
      const { productId, comboId, quantity, redirectUrl } = req.body || {};

      const result = await shiprocketCheckoutService.createCheckoutToken({
        cartId,
        userId,
        productId,
        comboId,
        quantity,
        redirectUrl
      });

      return ApiResponse.success(res, result, 'Shiprocket checkout token generated');
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * Public checkout config endpoint (returns non-secret script/css URLs & enablement status)
   */
  getPublicConfig = async (_req: Request, res: Response) => {
    const isProd = ENV.SHIPROCKET_ENV === 'production';
    return ApiResponse.success(res, {
      enabled: ENV.SHIPROCKET_CHECKOUT_ENABLED && shiprocketClient.isConfigured(),
      env: ENV.SHIPROCKET_ENV,
      scriptUrl: isProd
        ? 'https://checkout-ui.shiprocket.com/assets/js/channels/shopify.js'
        : 'https://customcheckoutfastrr.netlify.app/assets/js/channels/shopify.js',
      cssUrl: isProd
        ? 'https://checkout-ui.shiprocket.com/assets/styles/shopify.css'
        : 'https://customcheckoutfastrr.netlify.app/assets/styles/shopify.css'
    });
  };

  /**
   * 5. POST /webhooks/shiprocket
   * Receives Shiprocket order lifecycle webhooks, validates & deduplicates, and responds 200 quickly.
   */
  orderWebhook = async (req: Request, res: Response) => {
    try {
      const rawBody = (req as any).rawBody || JSON.stringify(req.body || {});
      const signatureHeader =
        (req.headers['x-api-hmac-sha256'] as string | undefined) ||
        (req.headers['x-shiprocket-hmac-sha256'] as string | undefined);

      const result = await shiprocketWebhookService.handleIncomingWebhook({
        rawBody,
        payload: req.body,
        signatureHeader,
        awaitProcessing: false
      });

      return res.status(200).json({
        ok: true,
        duplicate: result.duplicate,
        deliveryKey: result.deliveryKey
      });
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * 9. GET /api/v1/shiprocket/orders/verify?oid=<id>
   * Verifies untrusted redirect hint against Shiprocket Order Details API & DB.
   */
  verifyRedirectOrder = async (req: Request, res: Response) => {
    try {
      const oid = String(req.query.oid || req.query.order_id || '');
      if (!oid) {
        return res.status(400).json({ success: false, message: 'oid query parameter is required' });
      }
      const result = await shiprocketOrderService.verifyRedirectOrder(oid);
      return ApiResponse.success(res, result, result.message);
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * Admin: Sync specific product or all products/collections to Shiprocket catalog webhook
   */
  adminSyncProduct = async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const synced = await shiprocketCatalogService.syncProductToShiprocket(id);
      return ApiResponse.success(res, { synced }, synced ? 'Product synced to Shiprocket' : 'Sync skipped or failed');
    } catch (err) {
      return handleError(res, err);
    }
  };

  adminSyncCollection = async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      const synced = await shiprocketCatalogService.syncCollectionToShiprocket(id);
      return ApiResponse.success(res, { synced }, synced ? 'Collection synced to Shiprocket' : 'Sync skipped or failed');
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * Admin: Fetch remote Order Details directly from Shiprocket
   */
  adminGetRemoteOrderDetails = async (req: Request, res: Response) => {
    try {
      const orderId = String(req.params.orderId);
      const result = await shiprocketClient.getOrderDetails(orderId);
      if (!result.ok) {
        return res.status(result.statusCode || 502).json({ success: false, message: result.error });
      }
      return ApiResponse.success(res, result.result);
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * Admin: Reconcile orders from Shiprocket Order List API
   */
  adminReconcileOrders = async (req: Request, res: Response) => {
    try {
      const { startDate, endDate, status, limit, page } = req.body || {};
      const result = await shiprocketOrderService.reconcileOrdersFromShiprocket({
        startDate,
        endDate,
        status,
        limit,
        page
      });
      return ApiResponse.success(res, result, 'Order reconciliation completed');
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * Admin: Initiate Refund via Shiprocket
   */
  adminInitiateRefund = async (req: Request, res: Response) => {
    try {
      const { orderId, amount, reason, idempotencyKey } = req.body || {};
      const adminName = (req as any).user?.name || 'Admin User';
      const result = await shiprocketRefundService.initiateRefund({
        orderIdOrNumber: orderId,
        amount,
        reason,
        adminName,
        idempotencyKey
      });
      return ApiResponse.success(res, result, 'Refund initiated with Shiprocket');
    } catch (err) {
      return handleError(res, err);
    }
  };

  /**
   * Admin: Refund Reports via Shiprocket
   */
  adminRefundReports = async (req: Request, res: Response) => {
    try {
      const from = String(req.query.from || '');
      const to = String(req.query.to || '');
      const page = parseInt(String(req.query.page || '0'), 10) || 0;
      const result = await shiprocketRefundService.getRefundReports({ from, to, page });
      return ApiResponse.success(res, result);
    } catch (err) {
      return handleError(res, err);
    }
  };
}

export const shiprocketController = new ShiprocketController();
