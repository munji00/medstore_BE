export interface CheckoutInitDto {
  cartId: string;
  addressId: string;
  paymentMethod: 'UPI' | 'Cards' | 'Net banking' | 'Cash on delivery';
}

export interface CheckoutSummary {
  orderId: string;
  orderNumber: string;
  subtotal: number;
  deliveryFee: number;
  codFee: number;
  couponDiscount: number;
  total: number;
  paymentMethod: string;
  status: string;
}
