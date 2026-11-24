import { CreatePaymentIntentDto, PaymentVerificationDto } from './payment.types.js';
import { store } from '../../db/store.js';

export class PaymentService {
  async createIntent(dto: CreatePaymentIntentDto) {
    return {
      gateway: 'RazorpayMock',
      orderId: dto.orderId,
      amount: dto.amount,
      currency: dto.currency || 'INR',
      keyId: 'rzp_test_medstore_mock',
      clientSecret: `sec_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      paymentMethodsAllowed: ['UPI', 'CARDS', 'NETBANKING', 'WALLET']
    };
  }

  async verifyPayment(dto: PaymentVerificationDto) {
    const order = store.orders.find(o => o.id === dto.orderId || o.orderNumber === dto.orderId);
    if (order) {
      order.paymentStatus = 'Paid';
      order.status = 'Confirmed';
    }
    return {
      verified: true,
      orderId: dto.orderId,
      status: 'CAPTURED',
      paymentId: dto.paymentId || `pay_${Date.now()}`
    };
  }
}
