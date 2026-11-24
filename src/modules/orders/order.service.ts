import { OrderRepository } from './order.repository.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { cache } from '../../infrastructure/redis/cache.js';
import { RedisKeys } from '../../infrastructure/redis/keys.js';
import { store } from '../../db/store.js';

export class OrderService {
  private repo = new OrderRepository();

  async getOrders(userId?: string, status?: string) {
    return this.repo.findAll({ userId, status });
  }

  async getOrder(idOrNumber: string): Promise<any> {
    const cacheKey = RedisKeys.orderTracking(idOrNumber);
    const cached = await cache.get(cacheKey);
    if (cached) return cached;

    const order = await this.repo.findByIdOrNumber(idOrNumber);
    if (!order) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Order not found');
    }

    await cache.set(cacheKey, order, 120);
    return order;
  }

  async cancelOrder(idOrNumber: string, reason: string, adminName?: string) {
    const order: any = await this.getOrder(idOrNumber);
    if (!order) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Order not found');
    }

    if (['Delivered', 'Cancelled', 'Returned'].includes(order.status)) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, `Cannot cancel order with status '${order.status}'`);
    }

    const updated = await this.repo.update(order.id, {
      status: 'Cancelled',
      cancellationReason: reason,
      cancelledAt: new Date().toISOString(),
      timeline: [
        ...order.timeline,
        {
          status: 'Cancelled',
          title: 'Order Cancelled',
          description: `Cancelled: ${reason}`,
          timestamp: new Date().toISOString(),
          completed: true,
          isCurrent: true
        }
      ]
    });

    // Invalidate tracking cache
    await cache.del(RedisKeys.orderTracking(order.id));
    await cache.del(RedisKeys.orderTracking(order.orderNumber));

    // Audit log
    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin User',
      action: 'CANCEL_ORDER',
      entity: 'Order',
      entityId: order.id,
      details: `Cancelled order ${order.orderNumber}. Reason: ${reason}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return updated;
  }

  async getInvoiceData(idOrNumber: string) {
    const order: any = await this.getOrder(idOrNumber);
    return {
      invoiceNumber: `INV-${order.orderNumber.replace('ORD-', '')}`,
      invoiceDate: order.placedAt,
      seller: {
        legalName: 'MedStore Health Solutions Private Limited',
        address: 'Plot 45, Biotech Park, Genome Valley, Hyderabad 500078',
        gstin: '36AAACM1234F1Z5',
        fssai: '10019047001234',
        pan: 'AAACM1234F'
      },
      customer: {
        name: order.customerName,
        mobile: order.customerMobile,
        address: order.address
      },
      orderNumber: order.orderNumber,
      orderDate: order.placedAt,
      items: order.items.map((item: any) => ({
        ...item,
        hsn: '30049099',
        taxRate: 12,
        taxAmount: Math.round((item.price * item.quantity * 12) / 112)
      })),
      pricing: {
        subtotal: order.subtotal,
        couponDiscount: order.couponDiscount,
        deliveryFee: order.deliveryFee,
        codFee: order.codFee,
        total: order.total
      },
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus
    };
  }
}
