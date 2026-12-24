export interface User {
  id: string;
  mobile: string;
  name: string;
  email?: string;
  createdAt: string;
}

export interface Address {
  id: string;
  userId: string;
  fullName: string;
  tag: 'Home' | 'Work' | 'Other';
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  imageUrl?: string | null;
  parentId?: string | null;
  count: number;
  sortOrder?: number;
  isActive?: boolean;
  shiprocketCollectionId?: bigint | number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductImage {
  id: string;
  url: string;
  kind: 'primary' | 'secondary' | 'gallery';
  sortOrder: number;
}

export interface Review {
  id: string;
  productId: string;
  userId?: string;
  userName: string;
  rating: number;
  text: string;
  isVerified: boolean;
  isDummy?: boolean;
  label?: string;
  isHidden?: boolean;
  createdAt: string;
}

export interface ProductCombo {
  id: string;
  productId: string;
  name: string;
  quantity: number;
  price: number;
  mrp?: number;
  image?: string | null;
  badge?: string | null;
  sortOrder?: number;
  isActive?: boolean;
  shiprocketVariantId?: bigint | number;
  product?: any;
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  slug: string;
  sku: string;
  name: string;
  shortBenefit: string;
  category: string;
  categoryId: string;
  dosageForm: 'Tablets' | 'Syrups and juices' | 'Powders' | 'Combos';
  brand: string;
  manufacturer: string;
  packSize: string;
  mrp: number; // in Rupees
  price: number; // in Rupees
  discountPercent: number;
  rating: number;
  reviewCount: number;
  ratingOverride?: number;
  stock: number;
  isRxRequired: boolean;
  isReturnable: boolean;
  returnDays: number;
  status: 'Published' | 'Draft' | 'Hidden';
  primaryImage: string;
  secondaryImage: string;
  galleryImages: string[];
  bottomImages?: string[];
  description: string;
  uses: string[];
  keyBenefits?: string[];
  directions: string;
  composition: string;
  sideEffects: string;
  warnings: string;
  storage: string;
  attachedCouponIds?: string[];
  substitutes?: {
    id: string;
    name: string;
    brand: string;
    price: number;
    image: string;
    slug: string;
  }[];
  combos?: ProductCombo[];
  shiprocketProductId?: bigint | number;
  shiprocketDefaultVariantId?: bigint | number;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  comboId?: string;
  quantity: number;
}

export interface Cart {
  id: string; // guest sessionId or userId
  items: CartItem[];
  couponCode?: string;
}

export interface Coupon {
  id: string;
  code: string;
  type: 'percentage' | 'flat' | 'free_delivery';
  value: number; // percent or rupees
  maxDiscount?: number;
  minOrder: number;
  scope: 'all' | 'category' | 'products';
  categoryIds?: string[];
  productIds?: string[];
  startsAt: string;
  endsAt: string;
  usageLimit: number;
  usedCount: number;
  perUserLimit: number;
  isActive: boolean;
  isDeleted?: boolean;
}

export type OrderStatus =
  | 'Pending payment'
  | 'Confirmed'
  | 'Packed'
  | 'Shipped'
  | 'In transit'
  | 'Out for delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Payment failed'
  | 'Return requested'
  | 'Returned';

export interface TimelineEvent {
  status: OrderStatus;
  title: string;
  description: string;
  timestamp: string;
  completed: boolean;
  isCurrent?: boolean;
}

export interface OrderItem {
  productId: string;
  comboId?: string;
  comboName?: string;
  name: string;
  price: number;
  mrp: number;
  quantity: number;
  image: string;
  isReturnable: boolean;
  returnedQty?: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerMobile: string;
  items: OrderItem[];
  address: Address;
  subtotal: number;
  couponDiscount: number;
  couponCode?: string;
  deliveryFee: number;
  codFee: number;
  total: number;
  paymentMethod: 'UPI' | 'Card' | 'Netbanking' | 'Cash on delivery';
  paymentStatus: 'Paid' | 'Pending' | 'Refunded';
  courier: 'Delhivery' | 'Shiprocket';
  awbNumber: string;
  courierTrackingUrl: string;
  status: OrderStatus;
  placedAt: string;
  expectedDeliveryDate: string;
  timeline: TimelineEvent[];
  checkoutSource?: 'NATIVE' | 'SHIPROCKET' | string;
  shiprocketOrderId?: string;
  fastrrOrderId?: string;
  platformOrderId?: string;
  shiprocketStatus?: string;
  shippingPlan?: string;
  rtoPrediction?: string;
  exactTotal?: number;
  cancellationReason?: string;
  cancelledAt?: string;
  cancellationDetails?: {
    refundSource: boolean;
    cancelShipment: boolean;
    restock: boolean;
    notify: boolean;
    internalNote?: string;
  };
}

export interface ReturnRequest {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  items: {
    productId: string;
    productName: string;
    quantity: number;
    price: number;
  }[];
  reason: string;
  status:
    | 'Requested'
    | 'Approved'
    | 'Rejected'
    | 'Pickup scheduled'
    | 'Picked up'
    | 'Received'
    | 'QC passed'
    | 'QC failed'
    | 'Refund initiated'
    | 'Closed';
  adminReason?: string;
  refundAmount: number;
  refundReference?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  adminName: string;
  action: string;
  entity: string;
  entityId: string;
  details: string;
  before?: any;
  after?: any;
  ip: string;
  timestamp: string;
}

export interface Settings {
  codFee: number;
  freeDeliveryThreshold: number;
  defaultDeliveryFee: number;
  maxCodOrderValue: number;
  defaultReturnWindowDays: number;
  defaultCourier: 'Delhivery' | 'Shiprocket';
}

export interface Banner {
  id: string;
  title: string;
  imageUrl: string;
  linkUrl?: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Notice {
  id: string;
  text: string;
  linkUrl?: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
