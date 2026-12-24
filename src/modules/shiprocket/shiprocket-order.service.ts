import { prisma } from '../../infrastructure/database/prisma.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { store } from '../../db/store.js';
import { logger } from '../../observability/logger.js';
import { smsService } from '../../infrastructure/sms/sms.service.js';
import { CartService } from '../cart/cart.service.js';
import { shiprocketClient } from './shiprocket.client.js';
import { shiprocketCatalogService, toAbsoluteAssetUrl } from './shiprocket-catalog.service.js';
import { ShiprocketOrderDetailsPayload } from './shiprocket.types.js';

function normalizeIndianPhone(rawPhone?: string | null): string {
  if (rawPhone) {
    const digits = rawPhone.replace(/\D/g, '').slice(-10);
    if (digits.length === 10) {
      return `+91 ${digits}`;
    }
  }
  return `+91 0000000000`;
}

function buildOrderNumberFromShiprocket(payload: ShiprocketOrderDetailsPayload): string {
  const fastrrId = payload.fastrr_order_id ? String(payload.fastrr_order_id).replace(/[^a-zA-Z0-9-]/g, '') : '';
  if (fastrrId) {
    return `SR-${fastrrId}`;
  }
  const suffix = String(payload.order_id).slice(-6).toUpperCase();
  return `SR-${suffix}`;
}

function mapAddressSnapshot(addr: any, fallbackPhone: string, fallbackEmail?: string | null) {
  const fullName = [addr?.first_name, addr?.last_name].filter(Boolean).join(' ').trim() || 'Shiprocket Customer';
  const addressLine = [addr?.line1, addr?.line2, addr?.landmark].filter(Boolean).join(', ').trim() || 'Address provided at Shiprocket checkout';
  return {
    fullName,
    tag: 'Home',
    phone: addr?.phone || fallbackPhone,
    alternatePhone: addr?.alternate_phone || null,
    addressLine,
    city: addr?.city || '',
    state: addr?.state || '',
    pincode: addr?.pincode || '',
    country: addr?.country || 'India',
    email: addr?.email || fallbackEmail || null
  };
}

function mapPaymentMethodEnum(payload: ShiprocketOrderDetailsPayload): 'UPI' | 'CARD' | 'NETBANKING' | 'CASH_ON_DELIVERY' {
  if (String(payload.payment_type).toUpperCase() === 'CASH_ON_DELIVERY') {
    return 'CASH_ON_DELIVERY';
  }
  const method = String(payload.payments?.[0]?.payment_method || '').toUpperCase();
  if (method.includes('CARD')) return 'CARD';
  if (method.includes('NET')) return 'NETBANKING';
  return 'UPI';
}

function mapPaymentMethodDisplay(enumVal: string): 'UPI' | 'Card' | 'Netbanking' | 'Cash on delivery' {
  switch (enumVal) {
    case 'CASH_ON_DELIVERY':
      return 'Cash on delivery';
    case 'CARD':
      return 'Card';
    case 'NETBANKING':
      return 'Netbanking';
    default:
      return 'UPI';
  }
}

function mapPaymentStatusEnum(payload: ShiprocketOrderDetailsPayload): 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' {
  const raw = String(payload.payment_status || payload.payments?.[0]?.payment_status || '').toLowerCase();
  if (raw === 'success' || raw === 'paid' || raw === 'captured') return 'PAID';
  if (raw === 'failed') return 'FAILED';
  if (raw === 'refunded') return 'REFUNDED';
  return 'PENDING';
}

function mapOrderStatusEnum(srStatus: string): 'PENDING_PAYMENT' | 'CONFIRMED' | 'PAYMENT_FAILED' {
  const normalized = String(srStatus || '').toUpperCase();
  if (normalized === 'SUCCESS') return 'CONFIRMED';
  if (normalized === 'FAILED') return 'PAYMENT_FAILED';
  return 'PENDING_PAYMENT';
}

function mapOrderStatusDisplay(enumVal: string) {
  switch (enumVal) {
    case 'CONFIRMED':
      return 'Confirmed';
    case 'PAYMENT_FAILED':
      return 'Payment failed';
    default:
      return 'Pending payment';
  }
}

function buildTimeline(srStatus: string, payload: ShiprocketOrderDetailsPayload) {
  const nowIso = payload.order_created_date || new Date().toISOString();
  const isSuccess = String(srStatus).toUpperCase() === 'SUCCESS';
  const isFailed = String(srStatus).toUpperCase() === 'FAILED';

  if (isFailed) {
    return [
      {
        status: 'Payment failed',
        title: 'Payment failed',
        description: 'Checkout payment was not completed on Shiprocket',
        timestamp: nowIso,
        completed: true,
        isCurrent: true
      }
    ];
  }

  return [
    {
      status: isSuccess ? 'Confirmed' : 'Pending payment',
      title: 'Order placed',
      description: `Via Shiprocket Checkout (${payload.source || 'web'})`,
      timestamp: nowIso,
      completed: true,
      isCurrent: !isSuccess
    },
    {
      status: 'Confirmed',
      title: 'Confirmed',
      description: payload.payment_type === 'CASH_ON_DELIVERY' ? 'COD order confirmed' : 'Payment verified',
      timestamp: isSuccess ? nowIso : '',
      completed: isSuccess,
      isCurrent: isSuccess
    },
    {
      status: 'Packed',
      title: 'Packed',
      description: 'Preparing order for dispatch',
      timestamp: '',
      completed: false
    },
    {
      status: 'Shipped',
      title: 'Shipped',
      description: `Courier handover (${payload.shipping_plan || 'Standard'})`,
      timestamp: '',
      completed: false
    },
    {
      status: 'Out for delivery',
      title: 'Out for delivery',
      description: '',
      timestamp: '',
      completed: false
    },
    {
      status: 'Delivered',
      title: 'Delivered',
      description: payload.edd ? `Expected by ${payload.edd}` : '',
      timestamp: '',
      completed: false
    }
  ];
}

export class ShiprocketOrderService {
  private cartService = new CartService();

  /**
   * Idempotently ingests & reconciles a Shiprocket order into PostgreSQL and in-memory store.
   * Safe against duplicate webhooks, concurrent redirect checks, and retries.
   */
  public async ingestShiprocketOrder(
    initialPayload: ShiprocketOrderDetailsPayload,
    source: 'WEBHOOK' | 'ORDER_DETAILS_API' | 'REDIRECT_VERIFY',
    options: { verifyRemote?: boolean } = {}
  ): Promise<{ order: any; verifiedStatus: string; newlyConfirmed: boolean }> {
    if (!initialPayload?.order_id) {
      throw new Error('Shiprocket order payload missing order_id');
    }

    const shiprocketOrderId = String(initialPayload.order_id);

    // 1. Optional authoritative server-to-server verification against Shiprocket Details API
    let payload = initialPayload;
    let sourceVerified = source === 'ORDER_DETAILS_API';

    if (options.verifyRemote && shiprocketClient.isConfigured()) {
      try {
        const remote = await shiprocketClient.getOrderDetails(shiprocketOrderId);
        if (remote.ok && remote.result && remote.result.order_id) {
          payload = remote.result;
          sourceVerified = true;
        }
      } catch (err: any) {
        logger.warn(`[ShiprocketOrder] Remote Order Details check skipped/failed for ${shiprocketOrderId}: ${err.message}`);
      }
    }

    const srStatus = String(payload.status || 'INITIATED').toUpperCase();
    const orderStatusEnum = mapOrderStatusEnum(srStatus);
    const paymentMethodEnum = mapPaymentMethodEnum(payload);
    const paymentStatusEnum = mapPaymentStatusEnum(payload);
    const phone = normalizeIndianPhone(payload.phone || payload.shipping_address?.phone);
    const customerEmail = payload.email || payload.shipping_address?.email || null;
    const addressSnapshot = mapAddressSnapshot(payload.shipping_address, phone, customerEmail);
    const billingSnapshot = payload.billing_address
      ? mapAddressSnapshot(payload.billing_address, phone, customerEmail)
      : null;

    // 2. Recover CheckoutSession (DB -> Redis fallback) for cartId / userId / item fallback
    let session: any = null;
    try {
      session = await prisma.shiprocketCheckoutSession.findUnique({ where: { shiprocketOrderId } });
    } catch {}
    if (!session) {
      session = await cache.get<any>(RedisKeys.shiprocketSession(shiprocketOrderId));
    }

    // 3. Resolve line items authoritatively
    const resolvedItems: Array<{
      productId: string;
      comboId: string | null;
      comboName: string | null;
      nameSnapshot: string;
      price: number;
      mrp: number;
      quantity: number;
      stockUnitsToDeduct: number;
      image: string;
      isReturnable: boolean;
    }> = [];

    const incomingItems = payload.cart_data?.items || [];
    for (const srItem of incomingItems) {
      const qty = Math.max(1, Number(srItem.quantity) || 1);
      const match = await shiprocketCatalogService.resolveShiprocketVariantId(String(srItem.variant_id));
      if (match) {
        const comboQty = match.combo ? Math.max(1, Number(match.combo.quantity || 2)) : 1;
        resolvedItems.push({
          productId: match.product.id,
          comboId: match.combo?.id || null,
          comboName: match.combo?.name || null,
          nameSnapshot: match.title,
          price: Number(srItem.catalog_data?.price ?? match.price),
          mrp: match.mrp || match.price,
          quantity: qty,
          stockUnitsToDeduct: qty * comboQty,
          image: match.imageUrl,
          isReturnable: match.product.isReturnable !== false
        });
      } else if (Array.isArray(session?.cartSnapshot)) {
        const snapMatch = session.cartSnapshot.find((s: any) => String(s.variantId) === String(srItem.variant_id));
        if (snapMatch) {
          resolvedItems.push({
            productId: snapMatch.productId,
            comboId: snapMatch.comboId || null,
            comboName: null,
            nameSnapshot: srItem.catalog_data?.name || snapMatch.name,
            price: Number(srItem.catalog_data?.price ?? snapMatch.price),
            mrp: snapMatch.mrp || snapMatch.price,
            quantity: qty,
            stockUnitsToDeduct: qty,
            image: toAbsoluteAssetUrl(srItem.catalog_data?.image_url),
            isReturnable: true
          });
        }
      }
    }

    // If payload had empty cart_data (common for CREATED/INITIATED), use checkout session snapshot
    if (resolvedItems.length === 0 && Array.isArray(session?.cartSnapshot)) {
      for (const snap of session.cartSnapshot) {
        resolvedItems.push({
          productId: snap.productId,
          comboId: snap.comboId || null,
          comboName: null,
          nameSnapshot: snap.name,
          price: Number(snap.price) || 0,
          mrp: Number(snap.mrp || snap.price) || 0,
          quantity: Math.max(1, Number(snap.quantity) || 1),
          stockUnitsToDeduct: Math.max(1, Number(snap.quantity) || 1),
          image: '/dummy-product.jpg',
          isReturnable: true
        });
      }
    }

    const subtotalCalc = resolvedItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
    const subtotalInt = Math.round(Number(payload.subtotal_price ?? subtotalCalc));
    const couponDiscountInt = Math.round(Number(payload.coupon_discount ?? 0));
    const prepaidDiscountInt = Math.round(Number(payload.prepaid_discount ?? 0));
    const shippingChargesInt = Math.round(Number(payload.shipping_charges ?? 0));
    const codChargesInt = Math.round(Number(payload.cod_charges ?? 0));
    const exactTotal = payload.total_amount_payable !== undefined && payload.total_amount_payable !== null
      ? Number(payload.total_amount_payable)
      : Math.max(0, subtotalInt - couponDiscountInt - prepaidDiscountInt + shippingChargesInt + codChargesInt);
    const totalInt = Math.round(exactTotal);

    const primaryPayment = Array.isArray(payload.payments) && payload.payments.length > 0 ? payload.payments[0] : null;
    const timeline = buildTimeline(srStatus, payload);
    const orderNumber = buildOrderNumberFromShiprocket(payload);

    let savedOrder: any = null;
    let newlyConfirmed = false;
    const productsToSyncStock: string[] = [];

    // 4. Transactional PostgreSQL persistence + atomic stock reservation
    try {
      savedOrder = await prisma.$transaction(async (tx) => {
        // Resolve or auto-create customer User record so FK constraint holds for guest Shiprocket orders
        let resolvedUserId = session?.userId || null;
        if (resolvedUserId) {
          const exists = await tx.user.findUnique({ where: { id: resolvedUserId } });
          if (!exists) resolvedUserId = null;
        }

        if (!resolvedUserId) {
          const existingUser = await tx.user.findUnique({ where: { mobile: phone } });
          if (existingUser) {
            resolvedUserId = existingUser.id;
            if ((!existingUser.name && addressSnapshot.fullName !== 'Shiprocket Customer') || (!existingUser.email && customerEmail)) {
              await tx.user.update({
                where: { id: existingUser.id },
                data: {
                  name: existingUser.name || addressSnapshot.fullName,
                  email: existingUser.email || customerEmail
                }
              });
            }
          } else {
            const createdUser = await tx.user.create({
              data: {
                mobile: phone,
                name: addressSnapshot.fullName,
                email: customerEmail,
                role: 'CUSTOMER'
              }
            });
            resolvedUserId = createdUser.id;
          }
        }

        const existing = await tx.order.findUnique({
          where: { shiprocketOrderId },
          include: { items: true }
        });

        // Prevent regressing a terminal SUCCESS order back to INITIATED/CREATED
        if (existing && existing.shiprocketStatus === 'SUCCESS' && srStatus !== 'SUCCESS') {
          logger.info(`[ShiprocketOrder] Ignoring stale status '${srStatus}' for already SUCCESS order ${shiprocketOrderId}`);
          return existing;
        }

        let stockDeductedFlag = existing?.stockDeducted || false;

        if (srStatus === 'SUCCESS' && !stockDeductedFlag) {
          newlyConfirmed = true;
          stockDeductedFlag = true;
          for (const item of resolvedItems) {
            const prod = await tx.product.findUnique({ where: { id: item.productId } });
            if (prod) {
              const newStock = Math.max(0, prod.stock - item.stockUnitsToDeduct);
              await tx.product.update({
                where: { id: prod.id },
                data: { stock: newStock }
              });
              productsToSyncStock.push(prod.id);
            }
          }
        }

        const commonOrderData = {
          userId: resolvedUserId,
          customerName: addressSnapshot.fullName,
          customerMobile: phone,
          customerEmail,
          addressSnapshot: addressSnapshot as any,
          billingAddressSnapshot: billingSnapshot as any,
          subtotal: subtotalInt,
          couponDiscount: couponDiscountInt,
          prepaidDiscount: prepaidDiscountInt,
          couponCode: Array.isArray(payload.coupon_codes) && payload.coupon_codes.length > 0 ? payload.coupon_codes.join(',') : null,
          deliveryFee: shippingChargesInt,
          codFee: codChargesInt,
          total: totalInt,
          exactTotal,
          paymentMethod: paymentMethodEnum,
          paymentStatus: paymentStatusEnum,
          paymentGateway: primaryPayment?.gateway || null,
          paymentTxnId: primaryPayment?.txn_id || null,
          pgTransactionId: primaryPayment?.pg_transaction_id || null,
          courier: 'Shiprocket',
          status: orderStatusEnum,
          checkoutSource: 'SHIPROCKET',
          shiprocketOrderId,
          fastrrOrderId: payload.fastrr_order_id ? String(payload.fastrr_order_id) : null,
          platformOrderId: payload.platform_order_id ? String(payload.platform_order_id) : null,
          shiprocketStatus: srStatus,
          shippingPlan: payload.shipping_plan || null,
          rtoPrediction: payload.rto_prediction || null,
          stockDeducted: stockDeductedFlag,
          expectedDeliveryDate: payload.edd || null,
          timelineSnapshot: timeline as any,
          rawShiprocketPayload: payload as any
        };

        let upserted: any;
        if (existing) {
          upserted = await tx.order.update({
            where: { id: existing.id },
            data: {
              ...commonOrderData,
              // Only overwrite items if we have non-empty resolved items and existing had none
              ...(existing.items.length === 0 && resolvedItems.length > 0
                ? {
                    items: {
                      create: resolvedItems.map(it => ({
                        productId: it.productId,
                        comboId: it.comboId,
                        comboName: it.comboName,
                        nameSnapshot: it.nameSnapshot,
                        price: Math.round(it.price),
                        mrp: Math.round(it.mrp),
                        quantity: it.quantity,
                        isReturnable: it.isReturnable
                      }))
                    }
                  }
                : {})
            },
            include: { items: true }
          });
        } else {
          upserted = await tx.order.create({
            data: {
              orderNumber,
              ...commonOrderData,
              placedAt: payload.order_created_date ? new Date(payload.order_created_date) : new Date(),
              items: {
                create: resolvedItems.map(it => ({
                  productId: it.productId,
                  comboId: it.comboId,
                  comboName: it.comboName,
                  nameSnapshot: it.nameSnapshot,
                  price: Math.round(it.price),
                  mrp: Math.round(it.mrp),
                  quantity: it.quantity,
                  isReturnable: it.isReturnable
                }))
              }
            },
            include: { items: true }
          });
        }

        if (session) {
          await tx.shiprocketCheckoutSession.updateMany({
            where: { shiprocketOrderId },
            data: {
              status: srStatus,
              reconciledOrderId: upserted.id
            }
          }).catch(() => {});
        }

        // Persist delivery address into addresses table automatically for future profile/checkout reuse
        if (
          resolvedUserId &&
          addressSnapshot.addressLine &&
          addressSnapshot.addressLine !== 'Address provided at Shiprocket checkout' &&
          addressSnapshot.pincode
        ) {
          const existingAddr = await tx.address.findFirst({
            where: {
              userId: resolvedUserId,
              addressLine: addressSnapshot.addressLine,
              pincode: addressSnapshot.pincode
            }
          }).catch(() => null);

          if (!existingAddr) {
            await tx.address.create({
              data: {
                userId: resolvedUserId,
                fullName: addressSnapshot.fullName,
                tag: 'Home',
                phone: addressSnapshot.phone || phone,
                addressLine: addressSnapshot.addressLine,
                city: addressSnapshot.city || '',
                state: addressSnapshot.state || '',
                pincode: addressSnapshot.pincode,
                isDefault: true
              }
            }).catch(() => {});
          }
        }

        return upserted;
      });
    } catch (dbErr: any) {
      logger.warn(`[ShiprocketOrder] DB persistence fallback for ${shiprocketOrderId}: ${dbErr.message}`);
    }

    // 5. Synchronize In-Memory Store cleanly (works both alongside DB and in offline fallback)
    const storeOrderIdx = store.orders.findIndex(
      (o: any) => o.shiprocketOrderId === shiprocketOrderId || o.orderNumber === orderNumber
    );
    const existingStoreOrder: any = storeOrderIdx >= 0 ? store.orders[storeOrderIdx] : null;
    if (!savedOrder && srStatus === 'SUCCESS' && !existingStoreOrder?.stockDeducted) {
      newlyConfirmed = true;
      for (const item of resolvedItems) {
        const p = store.products.find(pr => pr.id === item.productId);
        if (p) {
          p.stock = Math.max(0, p.stock - item.stockUnitsToDeduct);
          productsToSyncStock.push(p.id);
        }
      }
    }

    const dto: any = {
      id: savedOrder?.id || existingStoreOrder?.id || `ord_sr_${shiprocketOrderId.slice(-8)}`,
      orderNumber: savedOrder?.orderNumber || orderNumber,
      userId: savedOrder?.userId || session?.userId || 'usr_guest',
      customerName: addressSnapshot.fullName,
      customerMobile: phone,
      items: resolvedItems.map(it => ({
        productId: it.productId,
        comboId: it.comboId || undefined,
        comboName: it.comboName || undefined,
        name: it.nameSnapshot,
        price: Math.round(it.price),
        mrp: Math.round(it.mrp),
        quantity: it.quantity,
        image: it.image,
        isReturnable: it.isReturnable
      })),
      address: addressSnapshot,
      subtotal: subtotalInt,
      couponDiscount: couponDiscountInt,
      deliveryFee: shippingChargesInt,
      codFee: codChargesInt,
      total: totalInt,
      exactTotal,
      paymentMethod: mapPaymentMethodDisplay(paymentMethodEnum),
      paymentStatus: paymentStatusEnum === 'PAID' ? 'Paid' : paymentStatusEnum === 'FAILED' ? 'Failed' : paymentStatusEnum === 'REFUNDED' ? 'Refunded' : 'Pending',
      courier: 'Shiprocket',
      awbNumber: savedOrder?.awbNumber || existingStoreOrder?.awbNumber || '',
      courierTrackingUrl: savedOrder?.courierTrackingUrl || existingStoreOrder?.courierTrackingUrl || '',
      status: mapOrderStatusDisplay(orderStatusEnum),
      placedAt: payload.order_created_date || existingStoreOrder?.placedAt || new Date().toISOString(),
      expectedDeliveryDate: payload.edd || '',
      timeline,
      checkoutSource: 'SHIPROCKET',
      shiprocketOrderId,
      fastrrOrderId: payload.fastrr_order_id ? String(payload.fastrr_order_id) : undefined,
      platformOrderId: payload.platform_order_id ? String(payload.platform_order_id) : undefined,
      shiprocketStatus: srStatus,
      shippingPlan: payload.shipping_plan || undefined,
      rtoPrediction: payload.rto_prediction || undefined,
      stockDeducted: srStatus === 'SUCCESS' ? true : (existingStoreOrder?.stockDeducted || false)
    };

    if (storeOrderIdx >= 0) {
      if (!(existingStoreOrder.shiprocketStatus === 'SUCCESS' && srStatus !== 'SUCCESS')) {
        store.orders[storeOrderIdx] = dto;
      }
    } else {
      store.orders.unshift(dto);
    }

    // 6. Post-ingestion side effects (Non-blocking: Cart clear, Stock sync webhooks, SMS, Cache invalidation)
    await cache.del(RedisKeys.orderTracking(dto.id)).catch(() => {});
    await cache.del(RedisKeys.orderTracking(dto.orderNumber)).catch(() => {});

    for (const pid of Array.from(new Set(productsToSyncStock))) {
      shiprocketCatalogService.triggerProductSyncAsync(pid);
    }

    if (srStatus === 'SUCCESS') {
      const cartId = session?.cartId || (payload.cart_data?.custom_attributes?.cart_id as string | undefined);
      if (cartId) {
        await this.cartService.clearCart(cartId).catch(() => {});
      }

      if (newlyConfirmed && phone && phone !== '+91 0000000000') {
        const smsData = {
          orderId: dto.id,
          orderNumber: dto.orderNumber,
          orderAmount: dto.total,
          customerName: dto.customerName,
          customerMobile: dto.customerMobile,
          paymentStatus: dto.paymentStatus,
          expectedDeliveryDate: dto.expectedDeliveryDate || '3-5 business days',
          courierName: 'Shiprocket'
        };
        smsService.sendOrderEvent('order_placed', smsData).catch(() => {});
        if (dto.paymentStatus === 'Paid') {
          smsService.sendOrderEvent('payment_successful', smsData).catch(() => {});
        }
        smsService.sendOrderEvent('order_confirmed', smsData).catch(() => {});
      }
    }

    logger.info(`[ShiprocketOrder] Processed order ${shiprocketOrderId} -> ${dto.orderNumber} [status=${srStatus}, source=${source}, verified=${sourceVerified}]`);
    return { order: dto, verifiedStatus: srStatus, newlyConfirmed };
  }

  /**
   * Verifies an order ID coming from untrusted browser redirect (?oid=...&ost=...).
   * Never trusts the client query param `ost`; checks authoritative Shiprocket Details API / DB.
   */
  public async verifyRedirectOrder(oid: string): Promise<{
    verifiedStatus: string;
    order: any | null;
    message: string;
  }> {
    if (!oid || typeof oid !== 'string') {
      return { verifiedStatus: 'UNKNOWN', order: null, message: 'Missing order reference' };
    }

    const cleanOid = oid.trim();

    // 1. Always try authoritative Shiprocket Details API when configured
    if (shiprocketClient.isConfigured()) {
      const remote = await shiprocketClient.getOrderDetails(cleanOid);
      if (remote.ok && remote.result && remote.result.order_id) {
        const { order, verifiedStatus } = await this.ingestShiprocketOrder(remote.result, 'REDIRECT_VERIFY', { verifyRemote: false });
        return {
          verifiedStatus,
          order,
          message: `Verified status from Shiprocket: ${verifiedStatus}`
        };
      }
    }

    // 2. Fallback to already-persisted DB / store order (from webhook)
    try {
      const dbOrder = await prisma.order.findFirst({
        where: {
          OR: [
            { shiprocketOrderId: cleanOid },
            { fastrrOrderId: cleanOid },
            { orderNumber: cleanOid }
          ]
        },
        include: { items: true }
      });
      if (dbOrder) {
        return {
          verifiedStatus: dbOrder.shiprocketStatus || 'INITIATED',
          order: {
            id: dbOrder.id,
            orderNumber: dbOrder.orderNumber,
            status: mapOrderStatusDisplay(dbOrder.status),
            shiprocketOrderId: dbOrder.shiprocketOrderId,
            paymentStatus: dbOrder.paymentStatus,
            total: dbOrder.total,
            expectedDeliveryDate: dbOrder.expectedDeliveryDate
          },
          message: 'Loaded verified order state from backend'
        };
      }
    } catch {}

    const storeMatch: any = store.orders.find(
      (o: any) => o.shiprocketOrderId === cleanOid || o.fastrrOrderId === cleanOid || o.orderNumber === cleanOid
    );
    if (storeMatch) {
      return {
        verifiedStatus: storeMatch.shiprocketStatus || 'INITIATED',
        order: storeMatch,
        message: 'Loaded verified order state from store'
      };
    }

    return {
      verifiedStatus: 'INITIATED',
      order: null,
      message: 'Awaiting payment confirmation from Shiprocket'
    };
  }

  /**
   * Syncs orders from Shiprocket Order List API (failsafe reconciliation per docs).
   */
  public async reconcileOrdersFromShiprocket(params: {
    startDate?: string;
    endDate?: string;
    status?: 'SUCCESS' | 'INITIATED';
    limit?: number;
    page?: number;
  } = {}): Promise<{ checked: number; synced: number }> {
    if (!shiprocketClient.isConfigured()) {
      return { checked: 0, synced: 0 };
    }

    const endDate = params.endDate || new Date().toISOString();
    const startDate = params.startDate || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const listRes = await shiprocketClient.listOrders({
      startDate,
      endDate,
      status: params.status || 'SUCCESS',
      limit: params.limit ?? 200,
      page: params.page ?? 0
    });

    if (!listRes.ok || !listRes.result?.data) {
      return { checked: 0, synced: 0 };
    }

    let synced = 0;
    for (const item of listRes.result.data) {
      const detailsRes = await shiprocketClient.getOrderDetails(item.id);
      if (detailsRes.ok && detailsRes.result) {
        await this.ingestShiprocketOrder(detailsRes.result, 'ORDER_DETAILS_API', { verifyRemote: false });
        synced++;
      }
    }

    return { checked: listRes.result.data.length, synced };
  }
}

export const shiprocketOrderService = new ShiprocketOrderService();
