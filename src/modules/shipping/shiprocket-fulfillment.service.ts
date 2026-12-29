import crypto from 'node:crypto';
import { prisma } from '../../infrastructure/database/prisma.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { ENV } from '../../config/env.js';
import { logger } from '../../observability/logger.js';
import { smsService } from '../../infrastructure/sms/sms.service.js';
import { SmsEventType } from '../../infrastructure/sms/sms.types.js';
import { store } from '../../db/store.js';
import { parseGramsFromPackSize } from '../shiprocket/shiprocket-catalog.service.js';
import { shiprocketShippingClient } from './shiprocket-shipping.client.js';

export interface TrackingScanEntry {
  date: string;
  status: string;
  activity: string;
  location: string;
}

const ORDER_STATUS_RANK: Record<string, number> = {
  PENDING_PAYMENT: 0,
  CONFIRMED: 1,
  PACKED: 2,
  SHIPPED: 3,
  IN_TRANSIT: 4,
  OUT_FOR_DELIVERY: 5,
  DELIVERED: 6
};

const TERMINAL_STATUSES = new Set(['CANCELLED', 'RETURNED', 'PAYMENT_FAILED']);

function formatShiprocketDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function sanitizePhone10(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return '9999999999';
}

function splitCustomerName(fullName?: string | null): { firstName: string; lastName: string } {
  const parts = String(fullName || 'Customer')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return {
    firstName: parts[0] || 'Customer',
    lastName: parts.slice(1).join(' ') || '.'
  };
}

export function mapShiprocketShipmentStatus(
  statusId?: number | string | null,
  statusText?: string | null
): string | null {
  const id = Number(statusId);
  if (Number.isFinite(id) && id > 0) {
    if (id === 7 || id === 23) return 'DELIVERED';
    if (id === 17) return 'OUT_FOR_DELIVERY';
    if (id === 18 || id === 38 || id === 39 || id === 40 || id === 41) return 'IN_TRANSIT';
    if (id === 6 || id === 42) return 'SHIPPED';
    if (id === 8 || id === 16) return 'CANCELLED';
    if (id === 10) return 'RETURNED';
    if (id === 9 || id === 12 || id === 13 || id === 14) return 'RETURN_REQUESTED';
    if ([1, 2, 3, 4, 5, 19, 20, 21, 22].includes(id)) return 'PACKED';
  }

  const text = String(statusText || '').trim().toLowerCase();
  if (!text) return null;
  if (text.includes('rto delivered') || text === 'returned') return 'RETURNED';
  if (text.includes('rto')) return 'RETURN_REQUESTED';
  if (text.includes('cancel')) return 'CANCELLED';
  if (text.includes('delivered')) return 'DELIVERED';
  if (text.includes('out for delivery') || text.includes('ofd')) return 'OUT_FOR_DELIVERY';
  if (text.includes('in transit') || text.includes('reached') || text.includes('dispatched') || text.includes('hub')) {
    return 'IN_TRANSIT';
  }
  if (text.includes('picked up') || text.includes('shipped') || text.includes('in_transit_started')) {
    return 'SHIPPED';
  }
  if (
    text.includes('awb') ||
    text.includes('label') ||
    text.includes('pickup') ||
    text.includes('manifest') ||
    text.includes('packed')
  ) {
    return 'PACKED';
  }
  return null;
}

export function shouldTransitionOrderStatus(currentStatus: string, nextStatus: string | null): boolean {
  if (!nextStatus) return false;
  if (currentStatus === nextStatus) return false;
  if (TERMINAL_STATUSES.has(currentStatus)) {
    return false;
  }
  if (currentStatus === 'DELIVERED') {
    return nextStatus === 'RETURN_REQUESTED' || nextStatus === 'RETURNED';
  }
  if (currentStatus === 'RETURN_REQUESTED') {
    return nextStatus === 'RETURNED';
  }
  if (['CANCELLED', 'RETURN_REQUESTED', 'RETURNED'].includes(nextStatus)) {
    return true;
  }

  const curRank = ORDER_STATUS_RANK[currentStatus] ?? -1;
  const nextRank = ORDER_STATUS_RANK[nextStatus] ?? -1;
  return nextRank > curRank;
}

export function buildOrderTimeline(
  targetStatus: string,
  placedAtIso: string,
  existingTimeline: any[] = [],
  extras: {
    courier?: string;
    awbNumber?: string;
    edd?: string;
    reason?: string;
    latestActivity?: string;
    nowIso?: string;
  } = {}
) {
  const nowIso = extras.nowIso || new Date().toISOString();
  const findTs = (statusLabel: string) => {
    const match = Array.isArray(existingTimeline)
      ? existingTimeline.find((s) => String(s?.status).toLowerCase() === statusLabel.toLowerCase() && s?.timestamp)
      : null;
    return match?.timestamp || '';
  };

  if (targetStatus === 'CANCELLED') {
    const priorCompleted = Array.isArray(existingTimeline)
      ? existingTimeline
          .filter((s) => s?.completed && String(s?.status).toLowerCase() !== 'cancelled')
          .map((s) => ({ ...s, isCurrent: false }))
      : [
          {
            status: 'Confirmed',
            title: 'Order confirmed',
            description: 'Order was placed.',
            timestamp: placedAtIso,
            completed: true,
            isCurrent: false
          }
        ];

    return [
      ...priorCompleted,
      {
        status: 'Cancelled',
        title: 'Order Cancelled',
        description: extras.reason ? `Cancelled: ${extras.reason}` : 'Order cancelled',
        timestamp: nowIso,
        completed: true,
        isCurrent: true
      }
    ];
  }

  const stepDefs = [
    {
      enumStatus: 'CONFIRMED',
      status: 'Confirmed',
      title: 'Order Confirmed',
      description: 'Your order has been confirmed and queued for dispatch.'
    },
    {
      enumStatus: 'PACKED',
      status: 'Packed',
      title: 'Packed & Ready for Pickup',
      description: extras.courier && extras.courier !== 'Shiprocket'
        ? `Packed & assigned to ${extras.courier}.`
        : 'Medicines and wellness items packed and ready for courier handover.'
    },
    {
      enumStatus: 'SHIPPED',
      status: 'Shipped',
      title: 'Shipped / Picked Up',
      description: extras.courier
        ? `Picked up by ${extras.courier}.`
        : 'Package handed over to courier partner.'
    },
    {
      enumStatus: 'IN_TRANSIT',
      status: 'In transit',
      title: 'In Transit',
      description: extras.latestActivity || 'Package is on its way to your destination hub.'
    },
    {
      enumStatus: 'OUT_FOR_DELIVERY',
      status: 'Out for delivery',
      title: 'Out for Delivery',
      description: extras.latestActivity || 'Our delivery partner is out to deliver your package today.'
    },
    {
      enumStatus: 'DELIVERED',
      status: 'Delivered',
      title: 'Delivered',
      description: 'Package delivered successfully.'
    }
  ];

  const effectiveEnum =
    targetStatus === 'RETURN_REQUESTED' || targetStatus === 'RETURNED' ? 'DELIVERED' : targetStatus;
  const targetRank = ORDER_STATUS_RANK[effectiveEnum] ?? 1;

  const baseSteps = stepDefs.map((def) => {
    const rank = ORDER_STATUS_RANK[def.enumStatus] ?? 1;
    const completed = rank <= targetRank;
    const isCurrent = def.enumStatus === targetStatus;
    const prevTs = findTs(def.status);
    let timestamp = prevTs;
    if (!timestamp && def.enumStatus === 'CONFIRMED') timestamp = placedAtIso;
    if (!timestamp && completed) timestamp = nowIso;
    return {
      status: def.status,
      title: def.title,
      description: def.description,
      timestamp,
      completed,
      isCurrent
    };
  });

  if (targetStatus === 'RETURN_REQUESTED' || targetStatus === 'RETURNED') {
    baseSteps.push({
      status: targetStatus === 'RETURNED' ? 'Returned' : 'Return requested',
      title: targetStatus === 'RETURNED' ? 'RTO / Returned' : 'RTO / Return Initiated',
      description: extras.latestActivity || 'Shipment return initiated with courier.',
      timestamp: nowIso,
      completed: true,
      isCurrent: true
    });
  }

  return baseSteps;
}

function normalizeScans(rawScans: any[]): TrackingScanEntry[] {
  if (!Array.isArray(rawScans)) return [];
  return rawScans
    .filter((s) => s && typeof s === 'object')
    .slice(0, 50)
    .map((s) => ({
      date: String(s.date || s.timestamp || ''),
      status: String(s['sr-status-label'] || s.status || s.current_status || ''),
      activity: String(s.activity || s.status || ''),
      location: String(s.location || '')
    }))
    .filter((s) => s.activity || s.status || s.location);
}

function mapEnumToDisplayStatus(statusEnum: string): string {
  const map: Record<string, string> = {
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
  return map[statusEnum] || statusEnum;
}

function mapEnumToSmsEvent(statusEnum: string): SmsEventType | null {
  switch (statusEnum) {
    case 'SHIPPED':
      return 'order_shipped';
    case 'IN_TRANSIT':
    case 'OUT_FOR_DELIVERY':
      return 'out_for_delivery';
    case 'DELIVERED':
      return 'order_delivered';
    case 'CANCELLED':
      return 'order_cancelled';
    default:
      return null;
  }
}

export class ShiprocketFulfillmentService {
  /**
   * Constant-time verification of Shiprocket Tracking Webhook `x-api-key` header.
   * Fails closed in production and by default whenever SHIPROCKET_REQUIRE_TRACKING_TOKEN !== 'false'.
   */
  public verifyTrackingWebhookToken(headerToken?: string | null): { ok: boolean; reason?: string } {
    const expected = String(ENV.SHIPROCKET_TRACKING_WEBHOOK_TOKEN || '').trim();
    if (!expected) {
      if (ENV.NODE_ENV === 'production' || ENV.SHIPROCKET_REQUIRE_TRACKING_TOKEN) {
        return { ok: false, reason: 'SHIPROCKET_TRACKING_WEBHOOK_TOKEN is not configured' };
      }
      return { ok: true };
    }

    const received = String(headerToken || '').trim();
    if (!received) {
      return { ok: false, reason: 'Missing x-api-key header' };
    }

    const a = Buffer.from(received, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, reason: 'Invalid webhook security token' };
    }
    return { ok: true };
  }

  /**
   * Idempotent shipment creation for an existing confirmed order:
   * 1) POST /orders/create/adhoc (persists srShippingOrderId + srShipmentId immediately)
   * 2) POST /courier/assign/awb (persists awbNumber + courier + courierTrackingUrl immediately)
   * 3) POST /courier/generate/pickup + POST /courier/generate/label (best-effort)
   */
  public async dispatchOrder(
    idOrNumber: string,
    options: { courierId?: number; adminName?: string } = {}
  ): Promise<{
    orderNumber: string;
    srShippingOrderId: string;
    srShipmentId: string;
    awbNumber: string | null;
    courier: string;
    shippingLabelUrl: string | null;
    pickupScheduledDate: string | null;
    courierTrackingUrl: string | null;
    warnings: string[];
  }> {
    if (!shiprocketShippingClient.isConfigured()) {
      throw new Error(
        'Shiprocket Shipping credentials (SHIPROCKET_API_EMAIL / SHIPROCKET_API_PASSWORD) are missing.'
      );
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [
          { id: idOrNumber },
          { orderNumber: idOrNumber },
          { shiprocketOrderId: idOrNumber },
          { fastrrOrderId: idOrNumber }
        ]
      },
      include: {
        items: true
      }
    });

    if (!order) {
      throw new Error(`Order '${idOrNumber}' not found in database.`);
    }

    if (['CANCELLED', 'PAYMENT_FAILED', 'RETURNED'].includes(order.status)) {
      throw new Error(`Cannot create shipment for order with status '${order.status}'.`);
    }

    if (order.status === 'PENDING_PAYMENT') {
      throw new Error('Cannot ship an order whose payment is still pending.');
    }

    const warnings: string[] = [];
    let srShippingOrderId = order.srShippingOrderId || '';
    let srShipmentId = order.srShipmentId || '';
    let awbNumber = order.awbNumber || null;
    let courier = order.courier || 'Shiprocket';
    let courierCompanyId = order.courierCompanyId || null;
    let courierTrackingUrl = order.courierTrackingUrl || null;
    let shippingLabelUrl = order.shippingLabelUrl || null;
    let pickupScheduledDate = order.pickupScheduledDate || null;

    // Step 1: Create Adhoc Order in Shiprocket Shipping if not yet created
    if (!srShippingOrderId || !srShipmentId) {
      const address: any = (order.addressSnapshot as any) || {};
      const fullName = address.fullName || order.customerName || 'Customer';
      const { firstName, lastName } = splitCustomerName(fullName);
      const billingPhone = sanitizePhone10(address.phone || order.customerMobile);
      const billingPincode = String(address.pincode || '').replace(/\D/g, '').slice(0, 6);
      if (!/^\d{6}$/.test(billingPincode)) {
        throw new Error(`Order ${order.orderNumber} does not have a valid 6-digit delivery pincode.`);
      }

      const productIds = Array.from(new Set(order.items.map((it) => it.productId).filter(Boolean)));
      const products =
        productIds.length > 0
          ? await prisma.product
              .findMany({
                where: { id: { in: productIds } },
                select: { id: true, sku: true, packSize: true, name: true }
              })
              .catch(() => [])
          : [];
      const productMap = new Map(products.map((p) => [p.id, p]));

      let totalWeightGrams = 0;
      const orderItems = order.items.map((it) => {
        const prod = productMap.get(it.productId);
        const parsedWeight = parseGramsFromPackSize(prod?.packSize);
        const unitGrams = parsedWeight.grams > 0 ? parsedWeight.grams : 200;
        totalWeightGrams += unitGrams * Math.max(1, it.quantity);

        return {
          name: String(it.nameSnapshot || prod?.name || 'Item').slice(0, 180),
          sku: String(prod?.sku || it.productId || 'MED-ITEM').slice(0, 50),
          units: Math.max(1, Number(it.quantity) || 1),
          selling_price: Math.max(0, Number(it.price) || 0),
          discount: 0,
          tax: 0,
          hsn: '30049099'
        };
      });

      const computedWeightKg = Number(
        Math.max(ENV.SHIPROCKET_DEFAULT_WEIGHT_KG, totalWeightGrams / 1000).toFixed(2)
      );

      const pickupLocationName = await this.resolvePickupLocationName();
      const billingAddress =
        [address.addressLine, address.line1, address.line2]
          .map((v) => String(v || '').trim())
          .filter(Boolean)
          .join(', ') ||
        String(address.address || '').trim() ||
        'Address Line 1';

      const adhocPayload = {
        order_id: order.orderNumber,
        order_date: formatShiprocketDateTime(order.placedAt instanceof Date ? order.placedAt : new Date()),
        pickup_location: pickupLocationName,
        comment: `SidHerb's Order ${order.orderNumber}`,
        billing_customer_name: firstName,
        billing_last_name: lastName,
        billing_address: billingAddress.slice(0, 190),
        billing_address_2: String(address.landmark || address.line2 || '').slice(0, 190),
        billing_city: address.city || 'Hyderabad',
        billing_pincode: billingPincode,
        billing_state: address.state || 'Telangana',
        billing_country: address.country || 'India',
        billing_email: address.email || order.customerEmail || 'orders@sidherbspharma.com',
        billing_phone: billingPhone,
        shipping_is_billing: true,
        order_items: orderItems,
        payment_method: order.paymentMethod === 'CASH_ON_DELIVERY' ? 'COD' : 'Prepaid',
        shipping_charges: Number(order.deliveryFee) || 0,
        giftwrap_charges: 0,
        transaction_charges: Number(order.codFee) || 0,
        total_discount: Number(order.couponDiscount) || 0,
        sub_total: Math.max(1, Number(order.subtotal) || Number(order.total)),
        length: ENV.SHIPROCKET_DEFAULT_LENGTH_CM,
        breadth: ENV.SHIPROCKET_DEFAULT_BREADTH_CM,
        height: ENV.SHIPROCKET_DEFAULT_HEIGHT_CM,
        weight: computedWeightKg
      };

      const created: any = await shiprocketShippingClient.createAdhocOrder(adhocPayload);
      const srOrderId = created?.order_id ?? created?.data?.order_id ?? created?.payload?.order_id;
      const srShipId = created?.shipment_id ?? created?.data?.shipment_id ?? created?.payload?.shipment_id;
      if (!srOrderId || !srShipId) {
        logger.error('[ShiprocketFulfillment] Unexpected createAdhocOrder response:', JSON.stringify(created));
        const detail =
          (typeof created?.message === 'string' && created.message.trim()) ||
          (typeof created?.error === 'string' && created.error.trim());
        throw new Error(
          detail
            ? `Shiprocket createAdhocOrder failed: ${detail}`
            : 'Shiprocket did not return order_id / shipment_id on createAdhocOrder.'
        );
      }

      srShippingOrderId = String(srOrderId);
      srShipmentId = String(srShipId);

      await prisma.order.update({
        where: { id: order.id },
        data: {
          srShippingOrderId,
          srShipmentId
        }
      });
    }

    // Step 2: Assign AWB if not yet assigned
    if (!awbNumber) {
      try {
        const awbRes = await shiprocketShippingClient.assignAwb(srShipmentId, options.courierId);
        const awbData = awbRes?.response?.data;
        if (awbData?.awb_code) {
          awbNumber = String(awbData.awb_code).trim();
          courier = awbData.courier_name ? String(awbData.courier_name).trim() : courier;
          courierCompanyId = awbData.courier_company_id ? Number(awbData.courier_company_id) : courierCompanyId;
          courierTrackingUrl = `https://shiprocket.co/tracking/${encodeURIComponent(awbNumber)}`;
          if (awbData.pickup_scheduled_date) {
            pickupScheduledDate = String(awbData.pickup_scheduled_date);
          }

          await prisma.order.update({
            where: { id: order.id },
            data: {
              awbNumber,
              courier,
              courierCompanyId,
              courierTrackingUrl,
              pickupScheduledDate
            }
          });
        } else {
          warnings.push('Shiprocket order created, but AWB assignment did not return an awb_code yet.');
        }
      } catch (err: any) {
        warnings.push(`Shiprocket order created (${srShippingOrderId}), AWB assignment deferred: ${err.message}`);
      }
    }

    // Step 3: Schedule pickup & generate label (only if AWB is assigned and not already scheduled)
    if (awbNumber && !pickupScheduledDate) {
      try {
        const pickupRes = await shiprocketShippingClient.schedulePickup(srShipmentId);
        if (pickupRes?.response?.pickup_scheduled_date) {
          pickupScheduledDate = String(pickupRes.response.pickup_scheduled_date);
        }
      } catch (err: any) {
        warnings.push(`Pickup scheduling warning: ${err.message}`);
      }
    }

    if (awbNumber && !shippingLabelUrl) {
      try {
        const labelRes = await shiprocketShippingClient.generateLabel(srShipmentId);
        if (labelRes?.label_url) {
          shippingLabelUrl = String(labelRes.label_url);
        }
      } catch (err: any) {
        warnings.push(`Label generation warning: ${err.message}`);
      }
    }

    const nextStatus = shouldTransitionOrderStatus(order.status, 'PACKED') ? 'PACKED' : order.status;
    const timelineSnapshot = buildOrderTimeline(
      nextStatus,
      order.placedAt instanceof Date ? order.placedAt.toISOString() : String(order.placedAt),
      Array.isArray(order.timelineSnapshot) ? (order.timelineSnapshot as any[]) : [],
      {
        courier,
        awbNumber: awbNumber || undefined
      }
    );

    await prisma.order.update({
      where: { id: order.id },
      data: {
        srShippingOrderId,
        srShipmentId,
        awbNumber,
        courier,
        courierCompanyId,
        courierTrackingUrl,
        shippingLabelUrl,
        pickupScheduledDate,
        status: nextStatus as any,
        timelineSnapshot: timelineSnapshot as any
      }
    });

    this.syncMemoryOrder(order.id, order.orderNumber, {
      courier,
      awbNumber: awbNumber || '',
      courierTrackingUrl: courierTrackingUrl || '',
      status: mapEnumToDisplayStatus(nextStatus) as any,
      timeline: timelineSnapshot
    });

    await this.invalidateOrderCaches(order);

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: options.adminName || 'Admin',
      action: 'SHIPROCKET_DISPATCH_ORDER',
      entity: 'Order',
      entityId: order.orderNumber,
      details: `Dispatched ${order.orderNumber} via Shiprocket (SR Order: ${srShippingOrderId}, Shipment: ${srShipmentId}, AWB: ${awbNumber || 'pending'})`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return {
      orderNumber: order.orderNumber,
      srShippingOrderId,
      srShipmentId,
      awbNumber,
      courier,
      shippingLabelUrl,
      pickupScheduledDate,
      courierTrackingUrl,
      warnings
    };
  }

  /**
   * Lists serviceable Shiprocket couriers (with rates & ETD) for an order so the
   * admin can explicitly review and choose a courier before confirming shipment.
   */
  public async getServiceableCouriersForOrder(idOrNumber: string): Promise<{
    orderId: string;
    orderNumber: string;
    pickupPostcode: string;
    deliveryPostcode: string;
    weightKg: number;
    cod: boolean;
    recommendedCourierId: number | null;
    couriers: Array<{
      courierCompanyId: number;
      courierName: string;
      rate: number;
      freightCharge: number;
      codCharges: number;
      estimatedDays: number;
      etd: string;
      rating: number | null;
      isSurface: boolean;
      recommended: boolean;
    }>;
  }> {
    if (!shiprocketShippingClient.isConfigured()) {
      throw new Error(
        'Shiprocket Shipping credentials (SHIPROCKET_API_EMAIL / SHIPROCKET_API_PASSWORD) are not configured.'
      );
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [
          { id: idOrNumber },
          { orderNumber: idOrNumber },
          { shiprocketOrderId: idOrNumber },
          { fastrrOrderId: idOrNumber }
        ]
      },
      include: { items: true }
    });

    if (!order) {
      throw new Error(`Order '${idOrNumber}' not found.`);
    }

    const address: any = (order.addressSnapshot as any) || {};
    const deliveryPostcode = String(address.pincode || '').replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(deliveryPostcode)) {
      throw new Error(`Order ${order.orderNumber} does not have a valid 6-digit delivery pincode.`);
    }

    const pickupPostcode = await this.resolvePickupPostcode();
    const productIds = Array.from(new Set(order.items.map((it) => it.productId).filter(Boolean)));
    const products =
      productIds.length > 0
        ? await prisma.product
            .findMany({
              where: { id: { in: productIds } },
              select: { id: true, packSize: true }
            })
            .catch(() => [])
        : [];
    const productMap = new Map(products.map((p) => [p.id, p]));

    let totalWeightGrams = 0;
    for (const it of order.items) {
      const prod = productMap.get(it.productId);
      const parsed = parseGramsFromPackSize(prod?.packSize);
      const unitGrams = parsed.grams > 0 ? parsed.grams : 200;
      totalWeightGrams += unitGrams * Math.max(1, it.quantity);
    }
    const weightKg = Number(Math.max(ENV.SHIPROCKET_DEFAULT_WEIGHT_KG, totalWeightGrams / 1000).toFixed(2));
    const cod = order.paymentMethod === 'CASH_ON_DELIVERY';

    const cacheKey = RedisKeys.courierServiceability(pickupPostcode, deliveryPostcode, String(weightKg), cod ? 1 : 0);
    let rawRes = await cache.get<any>(cacheKey).catch(() => null);
    if (!rawRes) {
      rawRes = await shiprocketShippingClient.checkServiceability({
        pickupPostcode,
        deliveryPostcode,
        weightKg,
        cod
      });
      await cache.set(cacheKey, rawRes, 300).catch(() => {});
    }

    const recommendedId =
      Number(rawRes?.data?.recommended_courier_company_id || rawRes?.data?.shiprocket_recommended_courier_id) || null;
    const companies: any[] = Array.isArray(rawRes?.data?.available_courier_companies)
      ? rawRes.data.available_courier_companies
      : [];

    const filtered = cod ? companies.filter((c) => Number(c.cod) === 1 || c.cod === undefined) : companies;
    const couriers = filtered
      .map((c: any) => {
        const companyId = Number(c.courier_company_id);
        return {
          courierCompanyId: companyId,
          courierName: String(c.courier_name || 'Courier').trim(),
          rate: Number(c.rate ?? c.freight_charge ?? 0),
          freightCharge: Number(c.freight_charge ?? 0),
          codCharges: Number(c.cod_charges ?? 0),
          estimatedDays: Math.max(1, parseInt(String(c.estimated_delivery_days || '3'), 10) || 3),
          etd: String(c.etd || ''),
          rating: c.rating !== undefined && c.rating !== null ? Number(c.rating) : null,
          isSurface: Number(c.is_surface) === 1 || String(c.mode || '').toLowerCase() === 'surface',
          recommended: recommendedId !== null && companyId === recommendedId
        };
      })
      .filter((c) => Number.isFinite(c.courierCompanyId) && c.courierCompanyId > 0)
      .sort((a, b) => Number(b.recommended) - Number(a.recommended) || a.rate - b.rate);

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      pickupPostcode,
      deliveryPostcode,
      weightKg,
      cod,
      recommendedCourierId: recommendedId,
      couriers
    };
  }

  private async resolvePickupPostcode(): Promise<string> {
    const envPin = String(ENV.SHIPROCKET_PICKUP_PINCODE || '').replace(/\D/g, '').slice(0, 6);
    if (/^\d{6}$/.test(envPin)) {
      return envPin;
    }

    const cachedPin = await cache.get<string>(RedisKeys.shippingPickupPostcode()).catch(() => null);
    if (cachedPin && /^\d{6}$/.test(cachedPin)) {
      return cachedPin;
    }

    try {
      const pickupRes = await shiprocketShippingClient.getPickupLocations();
      const addresses: any[] = pickupRes?.data?.shipping_address || [];
      const targetName = String(ENV.SHIPROCKET_PICKUP_LOCATION || 'Primary').trim().toLowerCase();
      const preferred =
        addresses.find((a) => String(a?.pickup_location || '').trim().toLowerCase() === targetName) ||
        addresses.find((a) => a?.is_primary_location) ||
        addresses[0];
      const fetchedPin = String(preferred?.pin_code || '').replace(/\D/g, '').slice(0, 6);
      if (/^\d{6}$/.test(fetchedPin)) {
        await cache.set(RedisKeys.shippingPickupPostcode(), fetchedPin, 86400).catch(() => {});
        return fetchedPin;
      }
    } catch (err: any) {
      logger.warn(`[ShiprocketFulfillment] Could not auto-resolve pickup pincode: ${err.message}`);
    }

    throw new Error(
      'Pickup pincode is not configured. Set SHIPROCKET_PICKUP_PINCODE in server .env or configure a primary pickup warehouse in Shiprocket.'
    );
  }

  private async resolvePickupLocationName(): Promise<string> {
    const envLoc = String(ENV.SHIPROCKET_PICKUP_LOCATION || '').trim();
    const envPin = String(ENV.SHIPROCKET_PICKUP_PINCODE || '').replace(/\D/g, '').slice(0, 6);

    try {
      const pickupRes = await shiprocketShippingClient.getPickupLocations();
      const addresses: any[] = pickupRes?.data?.shipping_address || [];
      if (addresses.length > 0) {
        if (envLoc) {
          const exact = addresses.find(
            (a) => String(a?.pickup_location || '').trim().toLowerCase() === envLoc.toLowerCase()
          );
          if (exact?.pickup_location) return String(exact.pickup_location).trim();
        }
        if (/^\d{6}$/.test(envPin)) {
          const byPin = addresses.find(
            (a) => String(a?.pin_code || '').replace(/\D/g, '').slice(0, 6) === envPin
          );
          if (byPin?.pickup_location) return String(byPin.pickup_location).trim();
        }
        const primary = addresses.find((a) => a?.is_primary_location) || addresses[0];
        if (primary?.pickup_location) return String(primary.pickup_location).trim();
      }
    } catch (err: any) {
      logger.warn(`[ShiprocketFulfillment] Could not verify pickup_location against Shiprocket: ${err.message}`);
    }

    return envLoc || 'Primary';
  }

  /**
   * Generates or returns an existing shipping label URL for an order.
   */
  public async getOrGenerateLabel(idOrNumber: string): Promise<{ labelUrl: string }> {
    const order = await prisma.order.findFirst({
      where: { OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }] }
    });
    if (!order) throw new Error('Order not found.');
    if (order.shippingLabelUrl) return { labelUrl: order.shippingLabelUrl };
    if (!order.srShipmentId) {
      throw new Error('Shipment has not been created on Shiprocket yet. Ship the order first.');
    }

    const res = await shiprocketShippingClient.generateLabel(order.srShipmentId);
    if (!res?.label_url) {
      throw new Error(res?.response || 'Shiprocket did not return a shipping label URL.');
    }

    await prisma.order.update({
      where: { id: order.id },
      data: { shippingLabelUrl: res.label_url }
    });
    await this.invalidateOrderCaches(order);
    return { labelUrl: res.label_url };
  }

  /**
   * Handles real-time courier scan webhooks from Shiprocket (`POST /webhooks/courier-tracking`).
   */
  public async handleTrackingWebhook(payload: any): Promise<{
    processed: boolean;
    duplicate?: boolean;
    matched?: boolean;
    orderNumber?: string;
    status?: string;
  }> {
    if (!payload || typeof payload !== 'object') {
      return { processed: false, matched: false };
    }

    const awb = payload.awb ? String(payload.awb).trim() : '';
    const orderRef = payload.order_id ? String(payload.order_id).trim() : '';
    const srOrderId = payload.sr_order_id ? String(payload.sr_order_id).trim() : '';
    const shipmentId = payload.shipment_id ? String(payload.shipment_id).trim() : '';
    const statusId = payload.current_status_id ?? payload.shipment_status_id;
    const statusText = payload.current_status || payload.shipment_status || '';
    const scanTs = payload.current_timestamp || payload.scans?.[0]?.date || '';

    const dedupSource = `${awb}|${srOrderId}|${shipmentId}|${orderRef}|${statusId}|${statusText}|${scanTs}`;
    const dedupHash = crypto.createHash('sha256').update(dedupSource).digest('hex').slice(0, 24);
    const dedupKey = RedisKeys.courierWebhookDedup(dedupHash);

    const alreadySeen = await cache.get<boolean>(dedupKey).catch(() => null);
    if (alreadySeen) {
      return { processed: true, duplicate: true };
    }
    await cache.set(dedupKey, true, 300).catch(() => {});

    const orClauses: any[] = [];
    if (awb) orClauses.push({ awbNumber: awb });
    if (shipmentId) orClauses.push({ srShipmentId: shipmentId });
    if (srOrderId) orClauses.push({ srShippingOrderId: srOrderId });
    if (orderRef) orClauses.push({ orderNumber: orderRef }, { id: orderRef });

    if (orClauses.length === 0) {
      return { processed: false, matched: false };
    }

    const order = await prisma.order.findFirst({ where: { OR: orClauses } });
    if (!order) {
      logger.warn(`[CourierWebhook] No matching order for awb=${awb} sr_order_id=${srOrderId} order_id=${orderRef}`);
      return { processed: true, matched: false };
    }

    const mappedStatus = mapShiprocketShipmentStatus(statusId, statusText);
    const scans = normalizeScans(payload.scans || []);
    const result = await this.applyTrackingState(order, {
      mappedStatus,
      rawStatusLabel: statusText ? String(statusText) : undefined,
      awb: awb || undefined,
      courier: payload.courier_name ? String(payload.courier_name).trim() : undefined,
      courierCompanyId: payload.courier_company_id ? Number(payload.courier_company_id) : undefined,
      edd: payload.etd || payload.edd ? String(payload.etd || payload.edd) : undefined,
      trackUrl: awb ? `https://shiprocket.co/tracking/${encodeURIComponent(awb)}` : undefined,
      scans
    });

    return {
      processed: true,
      matched: true,
      orderNumber: order.orderNumber,
      status: result.newStatus
    };
  }

  /**
   * Pulls latest live tracking checkpoints directly from Shiprocket API v2.
   */
  public async refreshTracking(idOrNumber: string): Promise<{
    refreshed: boolean;
    message?: string;
    orderNumber: string;
    status: string;
  }> {
    const order = await prisma.order.findFirst({
      where: {
        OR: [
          { id: idOrNumber },
          { orderNumber: idOrNumber },
          { awbNumber: idOrNumber },
          { shiprocketOrderId: idOrNumber }
        ]
      }
    });

    if (!order) {
      throw new Error('Order not found.');
    }

    if (!shiprocketShippingClient.isConfigured()) {
      return {
        refreshed: false,
        message: 'Live courier API credentials not configured; returning stored status.',
        orderNumber: order.orderNumber,
        status: mapEnumToDisplayStatus(order.status)
      };
    }

    if (!order.awbNumber && !order.srShippingOrderId) {
      return {
        refreshed: false,
        message: 'Shipment AWB has not been assigned yet.',
        orderNumber: order.orderNumber,
        status: mapEnumToDisplayStatus(order.status)
      };
    }

    let trackData: any = null;
    if (order.awbNumber) {
      const res = await shiprocketShippingClient.trackByAwb(order.awbNumber);
      trackData = res?.tracking_data;
    } else if (order.srShippingOrderId) {
      const res = await shiprocketShippingClient.trackByOrderId(order.orderNumber);
      const firstKey = res && typeof res === 'object' ? Object.keys(res)[0] : '';
      trackData = firstKey ? res[firstKey]?.tracking_data : res?.tracking_data;
    }

    if (!trackData) {
      return {
        refreshed: false,
        message: 'No live tracking update returned from courier yet.',
        orderNumber: order.orderNumber,
        status: mapEnumToDisplayStatus(order.status)
      };
    }

    const headTrack = Array.isArray(trackData.shipment_track) ? trackData.shipment_track[0] : null;
    const statusText = headTrack?.current_status || '';
    const mappedStatus = mapShiprocketShipmentStatus(trackData.shipment_status, statusText);
    const scans = normalizeScans(trackData.shipment_track_activities || []);

    const applied = await this.applyTrackingState(order, {
      mappedStatus,
      rawStatusLabel: statusText || undefined,
      awb: headTrack?.awb_code || order.awbNumber || undefined,
      courier: headTrack?.courier_name || undefined,
      courierCompanyId: headTrack?.courier_company_id ? Number(headTrack.courier_company_id) : undefined,
      edd: trackData.etd || headTrack?.edd || undefined,
      trackUrl: trackData.track_url || undefined,
      scans
    });

    return {
      refreshed: true,
      orderNumber: order.orderNumber,
      status: mapEnumToDisplayStatus(applied.newStatus)
    };
  }

  /**
   * Cancels the corresponding shipment in Shiprocket API v2 when an admin cancels an order.
   */
  public async cancelShipmentForOrder(order: {
    id: string;
    orderNumber: string;
    srShippingOrderId?: string | null;
  }): Promise<{ cancelledOnShiprocket: boolean; message?: string }> {
    if (!order.srShippingOrderId) {
      return { cancelledOnShiprocket: false, message: 'No Shiprocket shipping order ID linked.' };
    }
    if (!shiprocketShippingClient.isConfigured()) {
      return { cancelledOnShiprocket: false, message: 'Shiprocket Shipping credentials not configured.' };
    }
    try {
      await shiprocketShippingClient.cancelOrders([order.srShippingOrderId]);
      return { cancelledOnShiprocket: true };
    } catch (err: any) {
      logger.warn(`[ShiprocketFulfillment] Remote shipment cancel failed for ${order.orderNumber}: ${err.message}`);
      return { cancelledOnShiprocket: false, message: err.message };
    }
  }

  private async applyTrackingState(
    order: any,
    update: {
      mappedStatus: string | null;
      rawStatusLabel?: string;
      awb?: string;
      courier?: string;
      courierCompanyId?: number;
      edd?: string;
      trackUrl?: string;
      scans: TrackingScanEntry[];
    }
  ): Promise<{ newStatus: string; statusChanged: boolean }> {
    const canTransition = shouldTransitionOrderStatus(order.status, update.mappedStatus);
    const nextStatus = canTransition && update.mappedStatus ? update.mappedStatus : order.status;
    const statusChanged = nextStatus !== order.status;

    const latestActivity = update.scans[0]?.activity
      ? `${update.scans[0].activity}${update.scans[0].location ? ` (${update.scans[0].location})` : ''}`
      : undefined;

    const nextAwb = update.awb || order.awbNumber || '';
    const nextCourier = update.courier || order.courier || 'Shiprocket';
    const nextTrackingUrl = update.trackUrl || order.courierTrackingUrl || '';
    const nextEdd = update.edd || order.expectedDeliveryDate || '';
    const mergedScans =
      update.scans.length > 0
        ? update.scans
        : Array.isArray(order.trackingScans)
          ? order.trackingScans
          : [];

    const timelineSnapshot = buildOrderTimeline(
      nextStatus,
      order.placedAt instanceof Date ? order.placedAt.toISOString() : String(order.placedAt),
      Array.isArray(order.timelineSnapshot) ? (order.timelineSnapshot as any[]) : [],
      {
        courier: nextCourier,
        awbNumber: nextAwb || undefined,
        edd: nextEdd || undefined,
        latestActivity
      }
    );

    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: nextStatus as any,
        ...(nextAwb ? { awbNumber: nextAwb } : {}),
        ...(nextCourier ? { courier: nextCourier } : {}),
        ...(update.courierCompanyId ? { courierCompanyId: update.courierCompanyId } : {}),
        ...(nextTrackingUrl ? { courierTrackingUrl: nextTrackingUrl } : {}),
        ...(nextEdd ? { expectedDeliveryDate: nextEdd } : {}),
        ...(update.rawStatusLabel ? { shiprocketStatus: update.rawStatusLabel } : {}),
        ...(mergedScans.length > 0 ? { trackingScans: mergedScans as any } : {}),
        timelineSnapshot: timelineSnapshot as any
      }
    });

    this.syncMemoryOrder(order.id, order.orderNumber, {
      courier: nextCourier,
      awbNumber: nextAwb,
      courierTrackingUrl: nextTrackingUrl,
      expectedDeliveryDate: nextEdd,
      status: mapEnumToDisplayStatus(nextStatus) as any,
      timeline: timelineSnapshot
    });

    await this.invalidateOrderCaches(order);

    if (statusChanged) {
      const smsEvent = mapEnumToSmsEvent(nextStatus);
      const mobile = order.customerMobile || (order.addressSnapshot as any)?.phone;
      if (smsEvent && mobile) {
        smsService
          .sendOrderEvent(smsEvent, {
            orderId: order.id,
            orderNumber: order.orderNumber,
            orderAmount: order.total,
            customerName: order.customerName,
            customerMobile: mobile,
            paymentStatus: order.paymentStatus === 'PAID' ? 'Paid' : String(order.paymentStatus || 'Pending'),
            trackingNumber: nextAwb,
            courierName: nextCourier,
            expectedDeliveryDate: nextEdd || '3-5 business days'
          })
          .catch(() => {});
      }
    }

    return { newStatus: nextStatus, statusChanged };
  }

  private syncMemoryOrder(orderId: string, orderNumber: string, patch: Record<string, any>) {
    const idx = store.orders.findIndex((o) => o.id === orderId || o.orderNumber === orderNumber);
    if (idx >= 0) {
      Object.assign(store.orders[idx], patch);
    }
  }

  private async invalidateOrderCaches(order: {
    id: string;
    orderNumber: string;
    shiprocketOrderId?: string | null;
    fastrrOrderId?: string | null;
    awbNumber?: string | null;
  }) {
    const keys = [
      RedisKeys.orderTracking(order.id),
      RedisKeys.orderTracking(order.orderNumber),
      order.shiprocketOrderId ? RedisKeys.orderTracking(order.shiprocketOrderId) : null,
      order.fastrrOrderId ? RedisKeys.orderTracking(order.fastrrOrderId) : null,
      order.awbNumber ? RedisKeys.orderTracking(order.awbNumber) : null
    ].filter(Boolean) as string[];
    await Promise.all(keys.map((k) => cache.del(k).catch(() => {})));
  }
}

export const shiprocketFulfillmentService = new ShiprocketFulfillmentService();
