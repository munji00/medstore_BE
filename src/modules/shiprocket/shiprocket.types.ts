export interface ShiprocketImage {
  src: string;
}

export interface ShiprocketCatalogOption {
  name: string;
  values: string[];
}

export interface ShiprocketCatalogVariant {
  id: number;
  title: string;
  price: string;
  compare_at_price?: string;
  sku: string;
  quantity: number;
  created_at: string;
  updated_at: string;
  taxable: boolean;
  grams: number;
  weight: number;
  weight_unit: string;
  image: ShiprocketImage;
  option_values: Record<string, string>;
}

export interface ShiprocketCatalogProduct {
  id: number;
  title: string;
  body_html: string;
  vendor: string;
  product_type: string;
  created_at: string;
  handle: string;
  updated_at: string;
  tags: string;
  status: 'active' | 'draft' | 'archived';
  image: ShiprocketImage;
  options: ShiprocketCatalogOption[];
  variants: ShiprocketCatalogVariant[];
}

export interface ShiprocketCatalogCollection {
  id: number;
  title: string;
  body_html: string;
  handle: string;
  image: ShiprocketImage;
  created_at: string;
  updated_at: string;
}

export interface ShiprocketCartItemInput {
  variant_id: string;
  quantity: number;
  catalog_data?: {
    price: number;
    name: string;
    image_url: string;
  };
}

export interface ShiprocketCheckoutTokenRequest {
  cart_data: {
    items: ShiprocketCartItemInput[];
    cart_discount?: {
      coupon_code: string;
      amount: number;
    };
    custom_attributes?: Record<string, unknown>;
    mobile_app: boolean;
  };
  redirect_url: string;
  timestamp: string;
}

export interface ShiprocketCheckoutTokenResult {
  token: string;
  expires_at: string;
  data: {
    order_id: string;
  };
}

export type ShiprocketOrderStatus = 'CREATED' | 'INITIATED' | 'FAILED' | 'SUCCESS';
export type ShiprocketPaymentType = 'CASH_ON_DELIVERY' | 'PREPAID';
export type ShiprocketPaymentStatus = 'Pending' | 'Success' | 'Failed';

export interface ShiprocketOrderAddress {
  phone?: string | null;
  alternate_phone?: string | null;
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  pincode?: string | null;
  state?: string | null;
  country?: string | null;
  country_code?: string | null;
  landmark?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  gender?: string | null;
}

export interface ShiprocketOrderPayment {
  txn_id?: string;
  payment_status?: string;
  gateway?: string;
  payment_method?: string;
  amount?: number;
  pg_transaction_id?: string;
  amount_received?: number;
  created_at?: string;
}

export interface ShiprocketOrderDetailsPayload {
  order_id: string;
  cart_data?: {
    items?: Array<{
      variant_id: string;
      quantity: number;
      catalog_data?: {
        price?: number;
        name?: string;
        image_url?: string;
      };
    }>;
    custom_attributes?: Record<string, unknown>;
  };
  redirect_url?: string;
  status: ShiprocketOrderStatus | string;
  source?: string | null;
  phone?: string | null;
  email?: string | null;
  shipping_plan?: string | null;
  shipping_address?: ShiprocketOrderAddress | null;
  shipping_charges?: number | null;
  rto_prediction?: string | null;
  edd?: string | null;
  billing_address?: ShiprocketOrderAddress | null;
  payment_type?: ShiprocketPaymentType | string | null;
  payment_status?: ShiprocketPaymentStatus | string | null;
  payments?: ShiprocketOrderPayment[] | null;
  coupon_codes?: string[] | null;
  coupon_discount?: number | null;
  prepaid_discount?: number | null;
  total_discount?: number | null;
  cod_charges?: number | null;
  subtotal_price?: number | null;
  total_amount_payable?: number | null;
  platform_order_id?: string | null;
  loyalty_points_applied?: number | null;
  discount_detail?: unknown;
  tags?: string[] | null;
  fastrr_order_id?: string | null;
  cart_id?: string | null;
  order_created_date?: string | null;
}

export interface ShiprocketOrderListRequest {
  startDate: string;
  endDate: string;
  timestamp: string;
  status?: 'SUCCESS' | 'INITIATED';
  limit?: number;
  page?: number;
}

export interface ShiprocketOrderListResult {
  total: number;
  page: number;
  limit: number;
  data: Array<{
    id: string;
    status: string;
  }>;
}

export interface ShiprocketRefundInitiateRequest {
  order_id: string;
  amount: number;
  timestamp?: string;
}

export interface ShiprocketRefundInitiateResponse {
  status?: boolean;
  ok?: boolean;
  data?: {
    success?: boolean;
    data?: {
      id: string;
      transaction_id?: string;
      amount: number;
      currency_code?: string | null;
      status: string;
      message?: string;
      cart_id?: string;
    };
  };
}

export interface ShiprocketRefundReportsRequest {
  from: string;
  to: string;
  page: number;
  timestamp?: string;
}

export interface ShiprocketApiResponse<T = any> {
  ok: boolean;
  statusCode: number;
  result?: T;
  raw?: any;
  error?: string;
}
