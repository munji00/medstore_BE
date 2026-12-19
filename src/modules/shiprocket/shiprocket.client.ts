import { ENV } from '../../config/env.js';
import { logger } from '../../observability/logger.js';
import { safeJsonStringify } from '../../common/utils/json.js';
import { signShiprocketPayload } from './shiprocket.crypto.js';
import {
  ShiprocketApiResponse,
  ShiprocketCatalogCollection,
  ShiprocketCatalogProduct,
  ShiprocketCheckoutTokenRequest,
  ShiprocketCheckoutTokenResult,
  ShiprocketOrderDetailsPayload,
  ShiprocketOrderListRequest,
  ShiprocketOrderListResult,
  ShiprocketRefundInitiateRequest,
  ShiprocketRefundReportsRequest
} from './shiprocket.types.js';

export class ShiprocketApiError extends Error {
  public readonly statusCode: number;
  public readonly responseBody?: unknown;

  constructor(message: string, statusCode: number, responseBody?: unknown) {
    super(message);
    this.name = 'ShiprocketApiError';
    this.statusCode = statusCode;
    this.responseBody = responseBody;
  }
}

export class ShiprocketClient {
  private get baseUrl(): string {
    return ENV.SHIPROCKET_BASE_URL.replace(/\/$/, '');
  }

  private get apiKey(): string {
    return ENV.SHIPROCKET_API_KEY;
  }

  private get apiSecret(): string {
    return ENV.SHIPROCKET_API_SECRET;
  }

  private get timeoutMs(): number {
    return ENV.SHIPROCKET_REQUEST_TIMEOUT_MS || 15000;
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiSecret);
  }

  /**
   * Executes a signed POST request against Shiprocket Checkout API with retries for transient failures.
   */
  public async postSigned<T = any>(
    path: string,
    payload: Record<string, any>,
    options: { maxRetries?: number; ensureTimestamp?: boolean } = {}
  ): Promise<ShiprocketApiResponse<T>> {
    if (!this.isConfigured()) {
      throw new ShiprocketApiError(
        'Shiprocket API credentials (SHIPROCKET_API_KEY / SHIPROCKET_API_SECRET) are not configured',
        503
      );
    }

    const bodyObj = options.ensureTimestamp !== false && !payload.timestamp
      ? { ...payload, timestamp: new Date().toISOString() }
      : payload;

    const rawBody = safeJsonStringify(bodyObj);
    const hmacSignature = signShiprocketPayload(rawBody, this.apiSecret);
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const maxRetries = options.maxRetries ?? 2;

    let lastError: any = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Key': this.apiKey,
            'X-Api-HMAC-SHA256': hmacSignature
          },
          body: rawBody,
          signal: AbortSignal.timeout(this.timeoutMs)
        });

        const parsed: any = await response.json().catch(() => null);

        if (response.status === 511) {
          logger.error(`[ShiprocketClient] Authentication failure (511) calling ${path}`);
          return {
            ok: false,
            statusCode: 511,
            raw: parsed,
            error: 'Invalid X-Api-Key or X-Api-HMAC-SHA256 signature (HTTP 511)'
          };
        }

        if (response.status === 404) {
          logger.warn(`[ShiprocketClient] Endpoint or resource not found (404) at ${path}`);
          return {
            ok: false,
            statusCode: 404,
            raw: parsed,
            error: 'Shiprocket resource not found (HTTP 404)'
          };
        }

        if (response.status >= 500 && attempt < maxRetries) {
          const delayMs = 250 * Math.pow(2, attempt) + Math.floor(Math.random() * 100);
          logger.warn(`[ShiprocketClient] Transient HTTP ${response.status} on ${path}. Retrying in ${delayMs}ms...`);
          await new Promise(resolve => setTimeout(resolve, delayMs));
          continue;
        }

        if (!response.ok || (parsed && parsed.ok === false)) {
          const errMessage =
            parsed?.error?.message ||
            parsed?.error ||
            parsed?.message ||
            `Shiprocket request failed with HTTP ${response.status}`;

          logger.error(`[ShiprocketClient] Request to ${path} failed (${response.status}): ${errMessage}`);
          return {
            ok: false,
            statusCode: response.status,
            raw: parsed,
            error: typeof errMessage === 'string' ? errMessage : JSON.stringify(errMessage)
          };
        }

        return {
          ok: true,
          statusCode: response.status,
          result: (parsed?.result ?? parsed?.data ?? parsed) as T,
          raw: parsed
        };
      } catch (err: any) {
        lastError = err;
        const isRetryable =
          err?.name === 'TimeoutError' ||
          err?.name === 'AbortError' ||
          err?.code === 'ECONNRESET' ||
          err?.code === 'ENOTFOUND' ||
          err?.type === 'system';

        if (isRetryable && attempt < maxRetries) {
          const delayMs = 250 * Math.pow(2, attempt) + Math.floor(Math.random() * 100);
          logger.warn(`[ShiprocketClient] Network/timeout error on ${path}: ${err.message}. Retrying in ${delayMs}ms...`);
          await new Promise(resolve => setTimeout(resolve, delayMs));
          continue;
        }
        break;
      }
    }

    const message = lastError?.message || 'Shiprocket API request failed';
    logger.error(`[ShiprocketClient] Exhausted retries for ${path}: ${message}`);
    return {
      ok: false,
      statusCode: 502,
      error: message
    };
  }

  /**
   * 2a. Catalog Product Webhook -> POST /wh/v1/custom/product
   */
  public async pushProductWebhook(product: ShiprocketCatalogProduct): Promise<ShiprocketApiResponse<{ ok: boolean; result: boolean }>> {
    return this.postSigned('/wh/v1/custom/product', product as any, {
      ensureTimestamp: false, // product schema uses created_at / updated_at; preserve exact Postman shape
      maxRetries: 2
    });
  }

  /**
   * 2b. Catalog Collection Webhook -> POST /wh/v1/custom/collection
   */
  public async pushCollectionWebhook(collection: ShiprocketCatalogCollection): Promise<ShiprocketApiResponse<{ ok: boolean; result: boolean }>> {
    return this.postSigned('/wh/v1/custom/collection', collection as any, {
      ensureTimestamp: false,
      maxRetries: 2
    });
  }

  /**
   * 3. Create Checkout Access Token -> POST /api/v1/access-token/checkout
   */
  public async createCheckoutAccessToken(
    payload: ShiprocketCheckoutTokenRequest
  ): Promise<ShiprocketApiResponse<ShiprocketCheckoutTokenResult>> {
    return this.postSigned<ShiprocketCheckoutTokenResult>('/api/v1/access-token/checkout', payload, {
      ensureTimestamp: true,
      maxRetries: 1
    });
  }

  /**
   * 6. Fetch Order Details -> POST /api/v1/custom-platform-order/details
   */
  public async getOrderDetails(orderId: string): Promise<ShiprocketApiResponse<ShiprocketOrderDetailsPayload>> {
    return this.postSigned<ShiprocketOrderDetailsPayload>(
      '/api/v1/custom-platform-order/details',
      {
        order_id: orderId,
        timestamp: new Date().toISOString()
      },
      { maxRetries: 2 }
    );
  }

  /**
   * 7. Fetch Order List -> POST /api/v1/custom-platform-order/details/list
   */
  public async listOrders(params: Omit<ShiprocketOrderListRequest, 'timestamp'> & { timestamp?: string }): Promise<ShiprocketApiResponse<ShiprocketOrderListResult>> {
    const limit = Math.min(250, Math.max(1, params.limit ?? 200));
    const page = Math.max(0, params.page ?? 0);

    return this.postSigned<ShiprocketOrderListResult>(
      '/api/v1/custom-platform-order/details/list',
      {
        startDate: params.startDate,
        endDate: params.endDate,
        timestamp: params.timestamp || new Date().toISOString(),
        ...(params.status ? { status: params.status } : {}),
        limit,
        page
      },
      { maxRetries: 2 }
    );
  }

  /**
   * 8a. Initiate Refund -> POST /api/v1/external/refund/initiate
   */
  public async initiateRefund(params: ShiprocketRefundInitiateRequest): Promise<ShiprocketApiResponse<any>> {
    if (!params.order_id || Number(params.amount) <= 0) {
      throw new ShiprocketApiError('order_id and positive amount (> 0) are required for refund initiation', 400);
    }

    return this.postSigned(
      '/api/v1/external/refund/initiate',
      {
        order_id: params.order_id,
        amount: Number(params.amount),
        timestamp: params.timestamp || new Date().toISOString()
      },
      { maxRetries: 1 } // avoid double refund retries on ambiguous responses unless idempotent upstream
    );
  }

  /**
   * 8b. Refund Reports -> POST /api/v1/external/refund/reports
   */
  public async getRefundReports(params: ShiprocketRefundReportsRequest): Promise<ShiprocketApiResponse<any>> {
    return this.postSigned(
      '/api/v1/external/refund/reports',
      {
        from: params.from,
        to: params.to,
        page: Math.max(0, params.page ?? 0),
        timestamp: params.timestamp || new Date().toISOString()
      },
      { maxRetries: 2 }
    );
  }
}

export const shiprocketClient = new ShiprocketClient();
