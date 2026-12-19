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
  users: User[] = [];

  addresses: Address[] = [];

  categories: Category[] = [];

  products: Product[] = [];

  reviews: Review[] = [];

  coupons: Coupon[] = [];

  carts: Map<string, Cart> = new Map();

  orders: Order[] = [];

  returnRequests: ReturnRequest[] = [];

  auditLogs: AuditLog[] = [];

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
