import { RefundRepository } from './refund.repository.js';
import { ReturnRequestDto } from './refund.types.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { store } from '../../db/store.js';

export class RefundService {
  private repo = new RefundRepository();

  async getReturns() {
    return this.repo.findAll();
  }

  async createReturnRequest(dto: any) {
    const order = store.orders.find(o => o.id === dto.orderId || o.orderNumber === dto.orderNumber);
    if (!order) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Order not found');
    }

    const item = order.items.find(i => i.productId === dto.productId);
    if (!item) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Product not found in this order');
    }

    if (!item.isReturnable) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'This item is non-returnable');
    }

    const returnRequest: ReturnRequestDto = {
      id: `ret_${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: dto.customerName || order.customerName,
      customerMobile: dto.customerMobile || order.customerMobile,
      productId: item.productId,
      productName: item.name,
      productImage: item.image,
      type: dto.type,
      reason: dto.reason,
      description: dto.description || '',
      photos: dto.photos || [],
      refundMethod: dto.refundMethod || 'Source',
      bankDetails: dto.bankDetails,
      status: 'Requested',
      createdAt: new Date().toISOString()
    };

    order.status = 'Return requested';
    return this.repo.create(returnRequest);
  }

  async updateReturnStatus(id: string, status: any, rejectionReason?: string, adminName?: string) {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new AppError(404, ErrorCodes.RESOURCE_NOT_FOUND, 'Return request not found');
    }

    const updated = await this.repo.update(id, { status });

    if (status === 'Refund issued') {
      const order = store.orders.find(o => o.id === existing.orderId);
      if (order) {
        order.paymentStatus = 'Refunded';
        order.status = 'Returned';
      }
    }

    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      adminName: adminName || 'Admin User',
      action: 'UPDATE_RETURN_STATUS',
      entity: 'ReturnRequest',
      entityId: id,
      details: `Return ${id} changed to ${status}${rejectionReason ? `. Rejection note: ${rejectionReason}` : ''}`,
      ip: '127.0.0.1',
      timestamp: new Date().toISOString()
    });

    return updated;
  }
}
