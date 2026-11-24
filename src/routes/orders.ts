import { Router, Request, Response } from 'express';
import { store } from '../db/store.js';
import { Order, OrderStatus, TimelineEvent } from '../db/types.js';

const router = Router();

function getUserId(req: Request): string {
  const customId = req.headers['x-user-id'] as string;
  return customId || 'usr_1';
}

// GET /api/v1/orders
router.get('/', (req: Request, res: Response) => {
  const userId = getUserId(req);
  const orders = store.orders
    .filter(o => o.userId === userId)
    .sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime());

  res.json({ success: true, data: orders });
});

// GET /api/v1/orders/:id
router.get('/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const order = store.orders.find(o => o.id === id || o.orderNumber === id);

  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found.' });
  }

  res.json({ success: true, data: order });
});

// POST /api/v1/orders
router.post('/', (req: Request, res: Response) => {
  const userId = getUserId(req);
  const user = store.users.find(u => u.id === userId);

  const {
    addressId,
    address: customAddress,
    items,
    paymentMethod = 'UPI',
    couponCode
  } = req.body;

  let deliveryAddress = customAddress;
  if (!deliveryAddress && addressId) {
    deliveryAddress = store.addresses.find(a => a.id === addressId);
  }
  if (!deliveryAddress) {
    deliveryAddress = store.addresses.find(a => a.userId === userId) || store.addresses[0];
  }

  if (!items || !items.length) {
    return res.status(400).json({ success: false, message: 'Cart items are required to place an order.' });
  }

  // Calculate pricing and check stock
  let subtotal = 0;
  const orderItems: any[] = [];

  for (const item of items) {
    const product = store.products.find(p => p.id === item.productId);
    if (!product) {
      return res.status(404).json({ success: false, message: `Product ${item.productId} not found.` });
    }
    if (product.stock < item.quantity) {
      return res.status(400).json({
        success: false,
        message: `Insufficient stock for ${product.name}. Only ${product.stock} units remaining.`
      });
    }

    // Reserve stock atomically
    product.stock -= item.quantity;

    const itemPrice = product.price;
    subtotal += itemPrice * item.quantity;

    orderItems.push({
      productId: product.id,
      name: product.name,
      price: itemPrice,
      mrp: product.mrp,
      quantity: item.quantity,
      image: product.primaryImage,
      isReturnable: product.isReturnable,
      returnedQty: 0
    });
  }

  // Delivery fee
  const deliveryFee = subtotal >= store.settings.freeDeliveryThreshold ? 0 : store.settings.defaultDeliveryFee;

  // Coupon discount
  let couponDiscount = 0;
  if (couponCode) {
    const coupon = store.coupons.find(c => c.code.toUpperCase() === couponCode.toUpperCase() && c.isActive);
    if (coupon && subtotal >= coupon.minOrder) {
      if (coupon.type === 'percentage') {
        const disc = Math.round((subtotal * coupon.value) / 100);
        couponDiscount = coupon.maxDiscount ? Math.min(disc, coupon.maxDiscount) : disc;
      } else if (coupon.type === 'flat') {
        couponDiscount = Math.min(coupon.value, subtotal);
      } else if (coupon.type === 'free_delivery') {
        couponDiscount = store.settings.defaultDeliveryFee;
      }
      coupon.usedCount += 1;
    }
  }

  // COD fee
  const isCod = paymentMethod === 'Cash on delivery';
  const codFee = isCod ? store.settings.codFee : 0;
  const total = Math.max(0, subtotal - couponDiscount + deliveryFee + codFee);

  // Generate order details
  const randomNum = Math.floor(10000 + Math.random() * 90000);
  const orderNumber = `ORD-${randomNum}`;
  const courier: 'Delhivery' | 'Shiprocket' = Math.random() > 0.5 ? 'Delhivery' : 'Shiprocket';
  const awbNumber = courier === 'Delhivery' ? `DEL-${Math.floor(1000000000 + Math.random() * 9000000000)}` : `SR-${Math.floor(10000000 + Math.random() * 90000000)}`;

  const now = new Date();
  const expDate = new Date();
  expDate.setDate(expDate.getDate() + 3);
  const formattedExpDate = expDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  const nowTimeStr = now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  const timeline: TimelineEvent[] = [
    {
      status: 'Confirmed',
      title: 'Order placed',
      description: nowTimeStr,
      timestamp: now.toISOString(),
      completed: true
    },
    {
      status: 'Confirmed',
      title: 'Confirmed',
      description: nowTimeStr,
      timestamp: now.toISOString(),
      completed: true,
      isCurrent: true
    },
    {
      status: 'Packed',
      title: 'Packed',
      description: 'Preparing package at central pharmacy',
      timestamp: '',
      completed: false
    },
    {
      status: 'Shipped',
      title: 'Shipped',
      description: `Courier: ${courier} · AWB ${awbNumber}`,
      timestamp: '',
      completed: false
    },
    {
      status: 'In transit',
      title: 'In transit',
      description: `Hub: ${deliveryAddress.city} Logistics Center`,
      timestamp: '',
      completed: false
    },
    {
      status: 'Out for delivery',
      title: 'Out for delivery',
      description: 'Delivery associate assigned',
      timestamp: '',
      completed: false
    },
    {
      status: 'Delivered',
      title: 'Delivered',
      description: `Expected by ${formattedExpDate}`,
      timestamp: '',
      completed: false
    }
  ];

  const newOrder: Order = {
    id: `ord_${Date.now()}`,
    orderNumber,
    userId: user?.id || 'usr_1',
    customerName: user?.name || deliveryAddress.fullName || 'Customer',
    customerMobile: user?.mobile || deliveryAddress.phone || '+91 9876543210',
    items: orderItems,
    address: deliveryAddress,
    subtotal,
    couponDiscount,
    couponCode,
    deliveryFee,
    codFee,
    total,
    paymentMethod,
    paymentStatus: isCod ? 'Pending' : 'Paid',
    courier,
    awbNumber,
    courierTrackingUrl: courier === 'Delhivery'
      ? `https://www.delhivery.com/track/package/${awbNumber}`
      : `https://shiprocket.co/tracking/${awbNumber}`,
    status: 'Confirmed',
    placedAt: now.toISOString(),
    expectedDeliveryDate: formattedExpDate,
    timeline
  };

  store.orders.unshift(newOrder);

  // Clear cart
  const cartId = (req.headers['x-cart-id'] as string) || 'guest_default';
  const cart = store.carts.get(cartId);
  if (cart) {
    cart.items = [];
    cart.couponCode = undefined;
  }

  res.status(201).json({
    success: true,
    message: 'Order created successfully!',
    data: newOrder
  });
});

// POST /api/v1/orders/:id/cancel
router.post('/:id/cancel', (req: Request, res: Response) => {
  const { id } = req.params;
  const { reason = 'Cancelled by customer' } = req.body;

  const order = store.orders.find(o => o.id === id || o.orderNumber === id);
  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found.' });
  }

  if (order.status === 'Delivered' || order.status === 'Cancelled') {
    return res.status(400).json({
      success: false,
      message: `Cannot cancel an order in ${order.status} status.`
    });
  }

  // Restore inventory
  for (const item of order.items) {
    const product = store.products.find(p => p.id === item.productId);
    if (product) {
      product.stock += item.quantity;
    }
  }

  order.status = 'Cancelled';
  order.cancellationReason = reason;
  order.cancelledAt = new Date().toISOString();
  if (order.paymentStatus === 'Paid') {
    order.paymentStatus = 'Refunded';
  }

  // Log audit
  store.auditLogs.unshift({
    id: `log_${Date.now()}`,
    adminName: 'Customer App',
    action: 'ORDER_CANCELLED',
    entity: 'Order',
    entityId: order.orderNumber,
    details: `Order cancelled by customer. Reason: ${reason}. Restocked items.`,
    ip: '127.0.0.1',
    timestamp: new Date().toISOString()
  });

  res.json({
    success: true,
    message: 'Order cancelled successfully. Refund initiated if paid.',
    data: order
  });
});

// POST /api/v1/orders/:id/advance-status (Helper for interactive live tracking demo)
router.post('/:id/advance-status', (req: Request, res: Response) => {
  const { id } = req.params;
  const order = store.orders.find(o => o.id === id || o.orderNumber === id);

  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found.' });
  }

  const steps: OrderStatus[] = ['Confirmed', 'Packed', 'Shipped', 'In transit', 'Out for delivery', 'Delivered'];
  const currentIndex = steps.indexOf(order.status);

  if (currentIndex === -1 || currentIndex >= steps.length - 1) {
    return res.json({ success: true, message: 'Order is already delivered or final.', data: order });
  }

  const nextStatus = steps[currentIndex + 1];
  order.status = nextStatus;

  // Update timeline
  const now = new Date();
  const timeStr = now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  for (let i = 0; i < order.timeline.length; i++) {
    const t = order.timeline[i];
    if (t.status === nextStatus) {
      t.completed = true;
      t.isCurrent = true;
      t.timestamp = now.toISOString();
      if (!t.description || t.description.startsWith('Expected')) {
        t.description = timeStr;
      }
    } else if (order.timeline.slice(0, i).some(x => x.status === nextStatus)) {
      t.isCurrent = false;
    } else {
      t.isCurrent = false;
    }
  }

  res.json({
    success: true,
    message: `Order status moved to ${nextStatus}`,
    data: order
  });
});

// GET /api/v1/orders/:id/invoice
router.get('/:id/invoice', (req: Request, res: Response) => {
  const { id } = req.params;
  const order = store.orders.find(o => o.id === id || o.orderNumber === id);

  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found.' });
  }

  const invoice = {
    invoiceNumber: `INV-${order.orderNumber.replace('ORD-', '')}`,
    invoiceDate: order.placedAt,
    orderNumber: order.orderNumber,
    seller: {
      name: 'MedStore Health Technologies Pvt. Ltd.',
      gstin: '29AABCM1234F1Z8',
      drugLicenceNo: 'DL-KA-BNG-2024-009182',
      address: '7th Floor, BioTech Innovation Hub, MG Road, Bengaluru, Karnataka 560001'
    },
    buyer: {
      name: order.customerName,
      phone: order.customerMobile,
      address: order.address
    },
    items: order.items.map(i => ({
      name: i.name,
      qty: i.quantity,
      unitPrice: Math.round(i.price / 1.12), // 12% GST assumed
      gstRate: '12%',
      gstAmount: Math.round(i.price - (i.price / 1.12)),
      total: i.price * i.quantity
    })),
    subtotal: order.subtotal,
    couponDiscount: order.couponDiscount,
    deliveryFee: order.deliveryFee,
    codFee: order.codFee,
    total: order.total,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus
  };

  res.json({ success: true, data: invoice });
});

export default router;
