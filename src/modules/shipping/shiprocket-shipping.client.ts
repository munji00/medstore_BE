import { ENV } from '../../config/env.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { logger } from '../../observability/logger.js';

const TOKEN_TTL_SECONDS = 9 * 24 * 60 * 60; // 9 days (Shiprocket JWT valid for 10 days / 240h)

export interface ShiprocketAdhocOrderResponse {
  order_id?: number;
  shipment_id?: number;
  status?: string;
  status_code?: number;
  onboarding_completed_now?: number;
  awb_code?: string;
  courier_company_id?: string | number;
  courier_name?: string;
}

export interface ShiprocketAwbAssignResponse {
  awb_assign_status?: number;
  response?: {
    data?: {
      courier_company_id?: number;
      awb_code?: string;
      courier_name?: string;
      shipment_id?: number;
      pickup_scheduled_date?: string;
    };
  };
}

export interface ShiprocketLabelResponse {
  label_created?: number;
  label_url?: string;
  response?: string;
}

export interface ShiprocketPickupResponse {
  pickup_status?: number;
  response?: {
    pickup_scheduled_date?: string;
    pickup_token_number?: string;
    status?: number;
    data?: string;
  };
}

export interface ShiprocketTrackResponse {
  tracking_data?: {
    track_status?: number;
    shipment_status?: number;
    shipment_track?: Array<{
      id?: number;
      awb_code?: string;
      courier_company_id?: number;
      shipment_id?: number;
      order_id?: number;
      pickup_date?: string;
      delivered_date?: string;
      current_status?: string;
      courier_name?: string;
      edd?: string;
      destination?: string;
    }>;
    shipment_track_activities?: Array<{
      date?: string;
      status?: string;
      activity?: string;
      location?: string;
      'sr-status'?: string | number;
      'sr-status-label'?: string;
    }>;
    track_url?: string;
    etd?: string;
    error?: string;
  };
}

function extractErrorMessage(parsed: any, statusCode: number): string {
  if (!parsed || typeof parsed !== 'object') {
    return `Shiprocket Shipping API failed with HTTP ${statusCode}`;
  }
  if (typeof parsed.message === 'string' && parsed.message.trim()) {
    return parsed.message.trim();
  }
  if (parsed.errors && typeof parsed.errors === 'object') {
    const first = Object.values(parsed.errors).flat()[0];
    if (typeof first === 'string' && first.trim()) {
      return first.trim();
    }
  }
  return `Shiprocket Shipping API failed with HTTP ${statusCode}`;
}

/**
 * Lightweight, Redis-cached client for Shiprocket Courier/Shipping API v2
 * (https://apiv2.shiprocket.in/v1/external).
 * Separate from Fastrr Checkout (checkout-api.shiprocket.com).
 */
export class ShiprocketShippingClient {
  private inflightAuthPromise: Promise<string> | null = null;

  public isConfigured(): boolean {
    return Boolean(ENV.SHIPROCKET_API_EMAIL && ENV.SHIPROCKET_API_PASSWORD);
  }

  public async invalidateToken(): Promise<void> {
    await cache.del(RedisKeys.shippingAuthToken()).catch(() => {});
  }

  public async getAuthToken(forceRefresh = false): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error('Shiprocket Shipping credentials (SHIPROCKET_API_EMAIL / SHIPROCKET_API_PASSWORD) are not configured.');
    }

    if (!forceRefresh) {
      const cachedToken = await cache.get<string>(RedisKeys.shippingAuthToken()).catch(() => null);
      if (cachedToken && typeof cachedToken === 'string') {
        return cachedToken;
      }
    }

    if (this.inflightAuthPromise) {
      return this.inflightAuthPromise;
    }

    this.inflightAuthPromise = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), ENV.SHIPROCKET_REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(`${ENV.SHIPROCKET_SHIPPING_BASE_URL}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: ENV.SHIPROCKET_API_EMAIL,
            password: ENV.SHIPROCKET_API_PASSWORD
          }),
          signal: controller.signal
        });

        const parsed: any = await res.json().catch(() => null);
        if (!res.ok || !parsed?.token) {
          throw new Error(extractErrorMessage(parsed, res.status));
        }

        await cache.set(RedisKeys.shippingAuthToken(), parsed.token, TOKEN_TTL_SECONDS).catch(() => {});
        return String(parsed.token);
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          throw new Error(`Shiprocket auth timeout after ${ENV.SHIPROCKET_REQUEST_TIMEOUT_MS}ms`);
        }
        throw err;
      } finally {
        clearTimeout(timeout);
        this.inflightAuthPromise = null;
      }
    })();

    return this.inflightAuthPromise;
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: any,
    retryOnUnauthorized = true
  ): Promise<T> {
    const token = await this.getAuthToken(false);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ENV.SHIPROCKET_REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(`${ENV.SHIPROCKET_SHIPPING_BASE_URL}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal
      });

      if (res.status === 401 && retryOnUnauthorized) {
        logger.warn('[ShiprocketShipping] Received 401; refreshing cached JWT token and retrying once');
        await this.invalidateToken();
        await this.getAuthToken(true);
        return this.request<T>(method, path, body, false);
      }

      const rawText = await res.text();
      let parsed: any = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : {};
      } catch {
        parsed = { message: rawText };
      }

      if (!res.ok) {
        throw new Error(extractErrorMessage(parsed, res.status));
      }

      // Shiprocket Shipping API v2 often returns HTTP 200 with logical status_code >= 400 or errors object
      if (parsed && typeof parsed === 'object') {
        const logicalStatus = Number(parsed.status_code);
        if (Number.isFinite(logicalStatus) && logicalStatus >= 400) {
          throw new Error(extractErrorMessage(parsed, logicalStatus));
        }
        if (parsed.errors && typeof parsed.errors === 'object' && Object.keys(parsed.errors).length > 0) {
          throw new Error(extractErrorMessage(parsed, Number.isFinite(logicalStatus) ? logicalStatus : res.status));
        }
      }

      return parsed as T;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error(`Shiprocket Shipping API timeout (${path}) after ${ENV.SHIPROCKET_REQUEST_TIMEOUT_MS}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  public async checkServiceability(params: {
    pickupPostcode: string;
    deliveryPostcode: string;
    weightKg: number;
    cod: boolean;
  }): Promise<any> {
    const qs = new URLSearchParams({
      pickup_postcode: params.pickupPostcode,
      delivery_postcode: params.deliveryPostcode,
      weight: String(Math.max(0.1, Number(params.weightKg.toFixed(2)))),
      cod: params.cod ? '1' : '0'
    });
    return this.request<any>('GET', `/courier/serviceability/?${qs.toString()}`);
  }

  public async getPickupLocations(): Promise<any> {
    return this.request<any>('GET', '/settings/company/pickup');
  }

  public async createAdhocOrder(payload: Record<string, any>): Promise<ShiprocketAdhocOrderResponse> {
    return this.request<ShiprocketAdhocOrderResponse>('POST', '/orders/create/adhoc', payload);
  }

  public async assignAwb(shipmentId: string | number, courierId?: number): Promise<ShiprocketAwbAssignResponse> {
    const payload: Record<string, any> = {
      shipment_id: Number(shipmentId)
    };
    if (courierId && Number.isFinite(courierId)) {
      payload.courier_id = Number(courierId);
    }
    return this.request<ShiprocketAwbAssignResponse>('POST', '/courier/assign/awb', payload);
  }

  public async schedulePickup(shipmentId: string | number): Promise<ShiprocketPickupResponse> {
    return this.request<ShiprocketPickupResponse>('POST', '/courier/generate/pickup', {
      shipment_id: [Number(shipmentId)]
    });
  }

  public async generateLabel(shipmentId: string | number): Promise<ShiprocketLabelResponse> {
    return this.request<ShiprocketLabelResponse>('POST', '/courier/generate/label', {
      shipment_id: [Number(shipmentId)]
    });
  }

  public async trackByAwb(awbCode: string): Promise<ShiprocketTrackResponse> {
    return this.request<ShiprocketTrackResponse>('GET', `/courier/track/awb/${encodeURIComponent(awbCode.trim())}`);
  }

  public async trackByOrderId(orderNumber: string): Promise<any> {
    return this.request<any>('GET', `/courier/track?order_id=${encodeURIComponent(orderNumber.trim())}`);
  }

  public async cancelOrders(srShippingOrderIds: Array<string | number>): Promise<any> {
    const ids = srShippingOrderIds
      .map((id) => Number(id))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (ids.length === 0) {
      throw new Error('No valid Shiprocket shipping order IDs provided for cancellation.');
    }
    return this.request<any>('POST', '/orders/cancel', { ids });
  }
}

export const shiprocketShippingClient = new ShiprocketShippingClient();
