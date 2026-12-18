import { CheckoutInitDto } from './checkout.types.js';
import { store } from '../../db/store.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCodes } from '../../common/errors/error.codes.js';
import { CartService } from '../cart/cart.service.js';
import { OrderRepository } from '../orders/order.repository.js';
import { orderQueue } from '../../infrastructure/queue/queues/order.queue.js';
import { smsService } from '../../infrastructure/sms/sms.service.js';
import { logger } from '../../observability/logger.js';

export class CheckoutService {
  private cartService = new CartService();
  private orderRepo = new OrderRepository();

  async processCheckout(userId: string, userName: string, userMobile: string, dto: CheckoutInitDto) {
    const isCod = dto.paymentMethod === 'Cash on delivery';
    const cart = await this.cartService.getCart(dto.cartId, isCod);

    if (!cart.items || cart.items.length === 0) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Your cart is empty');
    }

    const address = store.addresses.find(a => a.id === dto.addressId) || store.addresses[0];
    if (!address) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, 'Valid delivery address is required');
    }

    if (isCod && cart.total > store.settings.maxCodOrderValue) {
      throw new AppError(400, ErrorCodes.INVALID_INPUT, `COD is not available for orders above ₹${store.settings.maxCodOrderValue}`);
    }

    const orderNumber = `ORD-${Math.floor(10000 + Math.random() * 90000)}`;
    const date = new Date();
    date.setDate(date.getDate() + 3);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const expectedDeliveryDate = `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;

    const newOrder = await this.orderRepo.create({
      id: `ord_${Date.now()}`,
      orderNumber,
      userId,
      customerName: userName || address.fullName,
      customerMobile: userMobile || address.phone,
      items: cart.items.map(item => ({
        productId: item.productId,
        name: item.comboName ? `${item.product.name} (${item.comboName})` : (item.product.displayName || item.product.name),
        price: item.price ?? item.product.price,
        mrp: item.mrp ?? item.product.mrp,
        quantity: item.quantity,
        image: item.image ?? item.product.primaryImage,
        isReturnable: item.product.isReturnable,
        comboId: item.comboId,
        comboName: item.comboName
      })),
      address: { ...address },
      subtotal: cart.subtotal,
      couponDiscount: cart.couponDiscount,
      deliveryFee: cart.deliveryFee,
      codFee: cart.codFee,
      total: cart.total,
      paymentMethod: dto.paymentMethod,
      paymentStatus: isCod ? 'Pending' : 'Paid',
      courier: 'Delhivery',
      awbNumber: `DEL-${Math.floor(10000000 + Math.random() * 90000000)}`,
      courierTrackingUrl: 'https://www.delhivery.com/track/package/DEL-88992211',
      status: 'Confirmed',
      placedAt: new Date().toISOString(),
      expectedDeliveryDate,
      timeline: [
        {
          status: 'Confirmed',
          title: 'Order placed',
          description: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
          timestamp: new Date().toISOString(),
          completed: true,
          isCurrent: true
        },
        {
          status: 'Confirmed',
          title: 'Confirmed',
          description: 'Payment verified',
          timestamp: new Date().toISOString(),
          completed: true
        },
        {
          status: 'Packed',
          title: 'Packed',
          description: 'Items packed in warehouse',
          timestamp: '',
          completed: false
        },
        {
          status: 'Shipped',
          title: 'Shipped',
          description: 'Courier handover',
          timestamp: '',
          completed: false
        },
        {
          status: 'In transit',
          title: 'In transit',
          description: '',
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
          description: `Expected by ${expectedDeliveryDate}`,
          timestamp: '',
          completed: false
        }
      ]
    });

    // Clear cart
    await this.cartService.clearCart(dto.cartId);

    // Send order placed SMS notification (safe & provider agnostic)
    const orderNotifData = {
      orderId: newOrder.id,
      orderNumber: newOrder.orderNumber,
      orderAmount: newOrder.total,
      customerName: newOrder.customerName,
      customerMobile: newOrder.customerMobile,
      paymentStatus: newOrder.paymentStatus,
      expectedDeliveryDate: newOrder.expectedDeliveryDate,
      courierName: newOrder.courier,
      trackingNumber: newOrder.awbNumber
    };

    smsService.sendOrderEvent('order_placed', orderNotifData).catch(err => {
      logger.error(`[Checkout] Failed to send order_placed SMS for ${newOrder.orderNumber}:`, err);
    });

    if (newOrder.paymentStatus === 'Paid') {
      smsService.sendOrderEvent('payment_successful', orderNotifData).catch(() => {});
      smsService.sendOrderEvent('order_confirmed', orderNotifData).catch(() => {});
    } else {
      smsService.sendOrderEvent('order_confirmed', orderNotifData).catch(() => {});
    }

    // Queue order notification
    try {
      await orderQueue.add('order-placed', { orderId: newOrder.id, orderNumber: newOrder.orderNumber });
    } catch (e) {}

    return newOrder;
  }
}
