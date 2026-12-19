import {
  Product,
  Category,
  User,
  Address,
  Cart,
  Coupon,
  Order,
  ReturnRequest,
  AuditLog,
  Settings,
  Review,
  Banner,
  Notice
} from './types.js';

class InMemoryStore {
  banners: Banner[] = [];
  notices: Notice[] = [];
  users: User[] = [
    {
      id: 'usr_1',
      mobile: '+91 9876543210',
      name: 'Mohd Umair',
      email: 'umair@example.com',
      createdAt: '2026-11-20T10:00:00Z'
    }
  ];

  addresses: Address[] = [
    {
      id: 'addr_1',
      userId: 'usr_1',
      fullName: 'Mohd Umair',
      tag: 'Home',
      phone: '+91 9876543210',
      addressLine: 'Flat 402, Green Valley Apartments, MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      isDefault: true
    }
  ];

  categories: Category[] = [
    { id: 'cat_tablets', name: 'Tablets', slug: 'tablets', count: 28 },
    { id: 'cat_syrups', name: 'Syrups and juices', slug: 'syrups-and-juices', count: 76 },
    { id: 'cat_powders', name: 'Powders', slug: 'powders', count: 57 },
    { id: 'cat_combos', name: 'Combos', slug: 'combos', count: 102 }
  ];

  products: Product[] = [];

  reviews: Review[] = [
    {
      id: 'rev_1',
      productId: 'prod_1',
      userId: 'usr_1',
      userName: 'Dr. Ramesh Sharma',
      rating: 5,
      text: 'Extremely good formulation. Observed genuine improvement in HbA1c in 3 months of consistent use alongside diet control.',
      isVerified: true,
      createdAt: '2026-11-10T14:22:00Z'
    },
    {
      id: 'rev_2',
      productId: 'prod_1',
      userName: 'Anita Nair',
      rating: 4,
      text: 'Prompt delivery and safe packaging. Very gentle on the stomach and effectively curbs sugar cravings.',
      isVerified: true,
      createdAt: '2026-11-14T09:15:00Z'
    },
    {
      id: 'rev_3',
      productId: 'prod_1',
      userName: 'Praveen Joshi',
      rating: 4,
      text: 'High quality genuine medicine. Recommended by my nutritionist.',
      isVerified: true,
      createdAt: '2026-11-18T16:40:00Z'
    }
  ];

  coupons: Coupon[] = [
    {
      id: 'cpn_1',
      code: 'WELCOME50',
      type: 'flat',
      value: 50,
      minOrder: 499,
      scope: 'all',
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: '2026-12-31T23:59:59Z',
      usageLimit: 5000,
      usedCount: 320,
      perUserLimit: 1,
      isActive: true
    },
    {
      id: 'cpn_2',
      code: 'HEALTH15',
      type: 'percentage',
      value: 15,
      maxDiscount: 150,
      minOrder: 799,
      scope: 'all',
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: '2026-12-31T23:59:59Z',
      usageLimit: 2000,
      usedCount: 450,
      perUserLimit: 2,
      isActive: true
    },
    {
      id: 'cpn_3',
      code: 'FREESHIP',
      type: 'free_delivery',
      value: 40,
      minOrder: 399,
      scope: 'all',
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: '2026-12-31T23:59:59Z',
      usageLimit: 10000,
      usedCount: 1200,
      perUserLimit: 3,
      isActive: true
    }
  ];

  carts: Map<string, Cart> = new Map();

  orders: Order[] = [
    {
      id: 'ord_101',
      orderNumber: 'ORD-98241',
      userId: 'usr_1',
      customerName: 'Mohd Umair',
      customerMobile: '+91 9876543210',
      items: [
        {
          productId: 'prod_1',
          name: 'Glucocare Forte',
          price: 528,
          mrp: 600,
          quantity: 2,
          image: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
          isReturnable: true
        }
      ],
      address: {
        id: 'addr_1',
        userId: 'usr_1',
        fullName: 'Mohd Umair',
        tag: 'Home',
        phone: '+91 9876543210',
        addressLine: 'Flat 402, Green Valley Apartments, MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
        isDefault: true
      },
      subtotal: 1056,
      couponDiscount: 50,
      couponCode: 'WELCOME50',
      deliveryFee: 0,
      codFee: 0,
      total: 1006,
      paymentMethod: 'UPI',
      paymentStatus: 'Paid',
      courier: 'Delhivery',
      awbNumber: 'DEL-9281748192',
      courierTrackingUrl: 'https://www.delhivery.com/track/package/DEL-9281748192',
      status: 'Shipped',
      placedAt: '2026-11-21T09:30:00Z',
      expectedDeliveryDate: '24 Nov 2026',
      timeline: [
        {
          status: 'Confirmed',
          title: 'Order placed',
          description: '21 Nov 2026, 09:30 AM',
          timestamp: '2026-11-21T09:30:00Z',
          completed: true
        },
        {
          status: 'Confirmed',
          title: 'Confirmed',
          description: '21 Nov 2026, 09:32 AM',
          timestamp: '2026-11-21T09:32:00Z',
          completed: true
        },
        {
          status: 'Packed',
          title: 'Packed',
          description: '21 Nov 2026, 02:15 PM',
          timestamp: '2026-11-21T14:15:00Z',
          completed: true
        },
        {
          status: 'Shipped',
          title: 'Shipped',
          description: 'Courier: Delhivery · AWB DEL-9281748192',
          timestamp: '2026-11-22T08:00:00Z',
          completed: true,
          isCurrent: true
        },
        {
          status: 'In transit',
          title: 'In transit',
          description: 'Hub: Bengaluru Sorting Center',
          timestamp: '2026-11-22T15:00:00Z',
          completed: false
        },
        {
          status: 'Out for delivery',
          title: 'Out for delivery',
          description: 'Expected today',
          timestamp: '',
          completed: false
        },
        {
          status: 'Delivered',
          title: 'Delivered',
          description: 'Expected by 24 Nov 2026',
          timestamp: '',
          completed: false
        }
      ]
    },
    {
      id: 'ord_102',
      orderNumber: 'ORD-98240',
      userId: 'usr_2',
      customerName: 'Suresh Kumar',
      customerMobile: '+91 9811223344',
      items: [
        {
          productId: 'prod_2',
          name: 'Cardiopure Omega',
          price: 560,
          mrp: 640,
          quantity: 1,
          image: 'https://images.unsplash.com/photo-1585435557343-3b092031a831?w=600&auto=format&fit=crop&q=80',
          isReturnable: true
        }
      ],
      address: {
        id: 'addr_2',
        userId: 'usr_2',
        fullName: 'Suresh Kumar',
        tag: 'Home',
        phone: '+91 9811223344',
        addressLine: '12 Sector 14',
        city: 'Gurugram',
        state: 'Haryana',
        pincode: '122001',
        isDefault: true
      },
      subtotal: 560,
      couponDiscount: 0,
      deliveryFee: 0,
      codFee: 49,
      total: 609,
      paymentMethod: 'Cash on delivery',
      paymentStatus: 'Pending',
      courier: 'Shiprocket',
      awbNumber: 'SR-78392109',
      courierTrackingUrl: 'https://shiprocket.co/tracking/SR-78392109',
      status: 'Packed',
      placedAt: '2026-11-21T11:15:00Z',
      expectedDeliveryDate: '25 Nov 2026',
      timeline: [
        {
          status: 'Confirmed',
          title: 'Order placed',
          description: '21 Nov 2026, 11:15 AM',
          timestamp: '2026-11-21T11:15:00Z',
          completed: true
        },
        {
          status: 'Confirmed',
          title: 'Confirmed',
          description: '21 Nov 2026, 11:16 AM',
          timestamp: '2026-11-21T11:16:00Z',
          completed: true
        },
        {
          status: 'Packed',
          title: 'Packed',
          description: '21 Nov 2026, 04:30 PM',
          timestamp: '2026-11-21T16:30:00Z',
          completed: true,
          isCurrent: true
        },
        {
          status: 'Shipped',
          title: 'Shipped',
          description: 'Ready for courier handover',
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
          description: 'Expected by 25 Nov 2026',
          timestamp: '',
          completed: false
        }
      ]
    },
    {
      id: 'ord_103',
      orderNumber: 'ORD-98239',
      userId: 'usr_3',
      customerName: 'Pooja Reddy',
      customerMobile: '+91 9988776655',
      items: [
        {
          productId: 'prod_3',
          name: 'GastroEase Probiotics',
          price: 478,
          mrp: 520,
          quantity: 2,
          image: 'https://images.unsplash.com/photo-1471864190281-a93a3070b6de?w=600&auto=format&fit=crop&q=80',
          isReturnable: true
        }
      ],
      address: {
        id: 'addr_3',
        userId: 'usr_3',
        fullName: 'Pooja Reddy',
        tag: 'Home',
        phone: '+91 9988776655',
        addressLine: 'Road No 36, Jubilee Hills',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500033',
        isDefault: true
      },
      subtotal: 956,
      couponDiscount: 0,
      deliveryFee: 0,
      codFee: 0,
      total: 956,
      paymentMethod: 'UPI',
      paymentStatus: 'Paid',
      courier: 'Delhivery',
      awbNumber: 'DEL-88992211',
      courierTrackingUrl: 'https://www.delhivery.com/track/package/DEL-88992211',
      status: 'Delivered',
      placedAt: '2026-11-18T10:00:00Z',
      expectedDeliveryDate: '21 Nov 2026',
      timeline: [
        { status: 'Confirmed', title: 'Order placed', description: '18 Nov 2026, 10:00 AM', timestamp: '2026-11-18T10:00:00Z', completed: true },
        { status: 'Confirmed', title: 'Confirmed', description: '18 Nov 2026, 10:05 AM', timestamp: '2026-11-18T10:05:00Z', completed: true },
        { status: 'Packed', title: 'Packed', description: '18 Nov 2026, 01:20 PM', timestamp: '2026-11-18T13:20:00Z', completed: true },
        { status: 'Shipped', title: 'Shipped', description: 'Courier: Delhivery', timestamp: '2026-11-19T09:00:00Z', completed: true },
        { status: 'In transit', title: 'In transit', description: 'Hub: Hyderabad', timestamp: '2026-11-20T12:00:00Z', completed: true },
        { status: 'Out for delivery', title: 'Out for delivery', description: 'Agent out for delivery', timestamp: '2026-11-21T08:30:00Z', completed: true },
        { status: 'Delivered', title: 'Delivered', description: 'Delivered to customer on 21 Nov 2026', timestamp: '2026-11-21T14:45:00Z', completed: true, isCurrent: true }
      ]
    }
  ];

  returnRequests: ReturnRequest[] = [];

  auditLogs: AuditLog[] = [
    {
      id: 'log_1',
      adminName: 'Admin System',
      action: 'INIT',
      entity: 'Platform',
      entityId: 'system',
      details: 'Platform initialized with catalog seed data.',
      ip: '127.0.0.1',
      timestamp: '2026-11-20T00:00:00Z'
    }
  ];

  settings: Settings = {
    codFee: 49,
    freeDeliveryThreshold: 500,
    defaultDeliveryFee: 40,
    maxCodOrderValue: 5000,
    defaultReturnWindowDays: 7,
    defaultCourier: 'Delhivery'
  };
}

export const store = new InMemoryStore();
