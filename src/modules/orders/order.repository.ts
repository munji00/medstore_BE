import { prisma } from '../../infrastructure/database/prisma.js';
import { store } from '../../db/store.js';
import { resolvePublicMediaUrl } from '../../infrastructure/storage/media-url.js';
import { OrderDto } from './order.types.js';

function mapDbOrderToDto(item: any, imageLookup?: Map<string, string>): OrderDto {
  const statusMap: Record<string, any> = {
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

  const paymentMethodMap: Record<string, string> = {
    UPI: 'UPI',
    CARD: 'Card',
    NETBANKING: 'Netbanking',
    CASH_ON_DELIVERY: 'Cash on delivery'
  };

  const paymentStatusMap: Record<string, any> = {
    PENDING: 'Pending',
    PAID: 'Paid',
    FAILED: 'Failed',
    REFUNDED: 'Refunded'
  };

  return {
    id: item.id,
    orderNumber: item.orderNumber,
    userId: item.userId,
    customerName: item.customerName,
    customerMobile: item.customerMobile,
    address: item.addressSnapshot || {},
    items: (item.items || []).map((it: any) => ({
      productId: it.productId,
      comboId: it.comboId || undefined,
      comboName: it.comboName || undefined,
      name: it.nameSnapshot,
      price: it.price,
      mrp: it.mrp,
      quantity: it.quantity,
      image:
        (it.comboId && imageLookup?.get(`combo:${it.comboId}`)) ||
        imageLookup?.get(`product:${it.productId}`) ||
        '/dummy-product.jpg',
      isReturnable: it.isReturnable
    })),
    subtotal: item.subtotal,
    couponDiscount: item.couponDiscount,
    deliveryFee: item.deliveryFee,
    codFee: item.codFee,
    total: item.total,
    paymentMethod: paymentMethodMap[item.paymentMethod] || item.paymentMethod,
    paymentStatus: paymentStatusMap[item.paymentStatus] || item.paymentStatus,
    courier: item.courier,
    awbNumber: item.awbNumber || '',
    courierTrackingUrl: item.courierTrackingUrl || '',
    ...(item.srShipmentId ? { srShipmentId: item.srShipmentId } : {}),
    ...(item.srShippingOrderId ? { srShippingOrderId: item.srShippingOrderId } : {}),
    ...(item.shippingLabelUrl ? { shippingLabelUrl: item.shippingLabelUrl } : {}),
    ...(item.pickupScheduledDate ? { pickupScheduledDate: item.pickupScheduledDate } : {}),
    ...(Array.isArray(item.trackingScans) ? { trackingScans: item.trackingScans } : {}),
    status: statusMap[item.status] || item.status,
    placedAt: item.placedAt instanceof Date ? item.placedAt.toISOString() : item.placedAt,
    expectedDeliveryDate: item.expectedDeliveryDate || '',
    timeline: Array.isArray(item.timelineSnapshot) ? item.timelineSnapshot : [],
    cancellationReason: item.cancellationReason || undefined,
    cancelledAt: item.cancelledAt instanceof Date ? item.cancelledAt.toISOString() : item.cancelledAt || undefined,
    ...(item.shiprocketOrderId ? { shiprocketOrderId: item.shiprocketOrderId } : {}),
    ...(item.fastrrOrderId ? { fastrrOrderId: item.fastrrOrderId } : {}),
    ...(item.checkoutSource ? { checkoutSource: item.checkoutSource } : {}),
    ...(item.shiprocketStatus ? { shiprocketStatus: item.shiprocketStatus } : {}),
    ...(item.shippingPlan ? { shippingPlan: item.shippingPlan } : {}),
    ...(item.exactTotal !== null && item.exactTotal !== undefined ? { exactTotal: item.exactTotal } : {})
  } as OrderDto;
}

async function buildOrderImageLookup(orders: any[]): Promise<Map<string, string>> {
  const lookup = new Map<string, string>();
  const productIds = Array.from(
    new Set(
      orders.flatMap((o) => (Array.isArray(o.items) ? o.items.map((it: any) => it.productId).filter(Boolean) : []))
    )
  );
  const comboIds = Array.from(
    new Set(
      orders.flatMap((o) => (Array.isArray(o.items) ? o.items.map((it: any) => it.comboId).filter(Boolean) : []))
    )
  );

  if (productIds.length === 0 && comboIds.length === 0) {
    return lookup;
  }

  try {
    const [products, combos] = await Promise.all([
      productIds.length > 0
        ? prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, primaryImage: true } })
        : [],
      comboIds.length > 0
        ? prisma.productCombo.findMany({ where: { id: { in: comboIds } }, select: { id: true, image: true } })
        : []
    ]);
    for (const p of products) {
      if (p.primaryImage) lookup.set(`product:${p.id}`, resolvePublicMediaUrl(p.primaryImage));
    }
    for (const c of combos) {
      if (c.image) lookup.set(`combo:${c.id}`, resolvePublicMediaUrl(c.image));
    }
  } catch {}

  return lookup;
}

export class OrderRepository {
  async findAll(filter?: { userId?: string; orderNumbers?: string[]; status?: string; allowAll?: boolean }): Promise<OrderDto[]> {
    const userId = filter?.userId;
    const orderNumbers = Array.isArray(filter?.orderNumbers) ? filter.orderNumbers.filter(Boolean) : [];
    const allowAll = Boolean(filter?.allowAll);

    if (!allowAll && !userId && orderNumbers.length === 0) {
      return [];
    }

    try {
      const where: any = {};
      const identityClauses: any[] = [];
      if (userId) identityClauses.push({ userId });
      if (orderNumbers.length > 0) {
        identityClauses.push({ orderNumber: { in: orderNumbers } });
        identityClauses.push({ shiprocketOrderId: { in: orderNumbers } });
      }
      if (identityClauses.length === 1) {
        Object.assign(where, identityClauses[0]);
      } else if (identityClauses.length > 1) {
        where.OR = identityClauses;
      }

      if (filter?.status) {
        const enumKey = String(filter.status).toUpperCase().replace(/\s+/g, '_');
        where.status = enumKey;
      }
      const items = await prisma.order.findMany({
        where,
        orderBy: { placedAt: 'desc' },
        include: { items: true }
      });
      const imageLookup = await buildOrderImageLookup(items);
      return items.map((item) => mapDbOrderToDto(item, imageLookup));
    } catch {}

    let list = [...store.orders];
    if (filter?.status) {
      list = list.filter(o => o.status === filter.status);
    }
    if (!allowAll) {
      const orderNumSet = new Set(orderNumbers);
      list = list.filter(
        (o: any) =>
          (userId && o.userId === userId) ||
          orderNumSet.has(o.orderNumber) ||
          (o.shiprocketOrderId && orderNumSet.has(o.shiprocketOrderId))
      );
    }
    return list as any;
  }

  async findByIdOrNumber(idOrNumber: string): Promise<OrderDto | null> {
    try {
      const item = await prisma.order.findFirst({
        where: {
          OR: [
            { id: idOrNumber },
            { orderNumber: idOrNumber },
            { shiprocketOrderId: idOrNumber },
            { fastrrOrderId: idOrNumber },
            { awbNumber: idOrNumber }
          ]
        },
        include: { items: true }
      });
      if (item) {
        const imageLookup = await buildOrderImageLookup([item]);
        return mapDbOrderToDto(item, imageLookup);
      }
    } catch {}

    return (
      store.orders.find(
        (o: any) =>
          o.id === idOrNumber ||
          o.orderNumber === idOrNumber ||
          o.shiprocketOrderId === idOrNumber ||
          o.fastrrOrderId === idOrNumber
      ) as any
    ) || null;
  }

  async create(order: OrderDto): Promise<OrderDto> {
    store.orders.unshift(order as any);
    try {
      const statusMap: Record<string, any> = {
        'Pending payment': 'PENDING_PAYMENT',
        Confirmed: 'CONFIRMED',
        Packed: 'PACKED',
        Shipped: 'SHIPPED',
        'In transit': 'IN_TRANSIT',
        'Out for delivery': 'OUT_FOR_DELIVERY',
        Delivered: 'DELIVERED',
        Cancelled: 'CANCELLED',
        'Payment failed': 'PAYMENT_FAILED',
        'Return requested': 'RETURN_REQUESTED',
        Returned: 'RETURNED'
      };
      const pmMap: Record<string, any> = {
        UPI: 'UPI',
        Card: 'CARD',
        Cards: 'CARD',
        Netbanking: 'NETBANKING',
        'Net banking': 'NETBANKING',
        'Cash on delivery': 'CASH_ON_DELIVERY'
      };
      const psMap: Record<string, any> = {
        Pending: 'PENDING',
        Paid: 'PAID',
        Failed: 'FAILED',
        Refunded: 'REFUNDED'
      };

      await prisma.order.create({
        data: {
          id: order.id,
          orderNumber: order.orderNumber,
          userId: order.userId,
          customerName: order.customerName,
          customerMobile: order.customerMobile,
          addressSnapshot: order.address || {},
          subtotal: Math.round(order.subtotal),
          couponDiscount: Math.round(order.couponDiscount || 0),
          deliveryFee: Math.round(order.deliveryFee || 0),
          codFee: Math.round(order.codFee || 0),
          total: Math.round(order.total),
          paymentMethod: pmMap[order.paymentMethod] || 'UPI',
          paymentStatus: psMap[order.paymentStatus] || 'PENDING',
          courier: order.courier || 'Delhivery',
          awbNumber: order.awbNumber,
          courierTrackingUrl: order.courierTrackingUrl,
          status: statusMap[order.status] || 'CONFIRMED',
          expectedDeliveryDate: order.expectedDeliveryDate,
          timelineSnapshot: order.timeline as any,
          items: {
            create: order.items.map((it: any) => ({
              productId: it.productId,
              comboId: it.comboId || null,
              comboName: it.comboName || null,
              nameSnapshot: it.name,
              price: Math.round(it.price),
              mrp: Math.round(it.mrp),
              quantity: it.quantity,
              isReturnable: it.isReturnable !== false
            }))
          }
        }
      });
    } catch {}
    return order;
  }

  async update(id: string, data: Partial<OrderDto>): Promise<OrderDto | null> {
    const order = store.orders.find(o => o.id === id);
    if (order) {
      Object.assign(order, data);
    }

    try {
      const updateData: any = {};
      if (data.status) {
        updateData.status = String(data.status).toUpperCase().replace(/\s+/g, '_');
      }
      if (data.paymentStatus) {
        updateData.paymentStatus = String(data.paymentStatus).toUpperCase();
      }
      if (data.courier) updateData.courier = data.courier;
      if (data.awbNumber) updateData.awbNumber = data.awbNumber;
      if (data.expectedDeliveryDate) updateData.expectedDeliveryDate = data.expectedDeliveryDate;
      if (data.cancellationReason) updateData.cancellationReason = data.cancellationReason;
      if (data.cancelledAt) updateData.cancelledAt = new Date(data.cancelledAt);
      if (data.timeline) updateData.timelineSnapshot = data.timeline;

      const updated = await prisma.order.update({
        where: { id },
        data: updateData,
        include: { items: true }
      });
      return mapDbOrderToDto(updated);
    } catch {}

    return (order as any) || null;
  }
}
