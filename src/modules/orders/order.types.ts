import { OrderStatus, TimelineEvent } from '../../db/types.js';

export interface OrderItemDto {
  productId: string;
  name: string;
  price: number;
  mrp: number;
  quantity: number;
  image: string;
  isReturnable: boolean;
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerMobile: string;
  items: OrderItemDto[];
  address: any;
  subtotal: number;
  couponDiscount: number;
  deliveryFee: number;
  codFee: number;
  total: number;
  paymentMethod: string;
  paymentStatus: 'Pending' | 'Paid' | 'Failed' | 'Refunded';
  courier: string;
  awbNumber: string;
  courierTrackingUrl: string;
  srShipmentId?: string;
  srShippingOrderId?: string;
  shippingLabelUrl?: string;
  pickupScheduledDate?: string;
  trackingScans?: Array<{ date: string; status: string; activity: string; location: string }>;
  status: OrderStatus;
  placedAt: string;
  expectedDeliveryDate: string;
  timeline: TimelineEvent[];
  cancellationReason?: string;
  cancelledAt?: string;
}
