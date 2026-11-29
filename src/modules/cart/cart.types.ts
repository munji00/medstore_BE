export interface CartItemDto {
  productId: string;
  quantity: number;
  comboId?: string;
}

export interface CartResponseItem {
  productId: string;
  comboId?: string;
  comboName?: string;
  comboQuantity?: number;
  price?: number;
  mrp?: number;
  image?: string;
  quantity: number;
  product: any;
  itemTotal: number;
}

export interface CartSummary {
  id: string;
  items: CartResponseItem[];
  subtotal: number;
  deliveryFee: number;
  codFee: number;
  couponDiscount: number;
  couponCode?: string;
  total: number;
  freeDeliveryThreshold: number;
  amountNeededForFreeDelivery: number;
}
