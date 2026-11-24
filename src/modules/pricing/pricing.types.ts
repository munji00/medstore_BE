export interface PricingCalculation {
  subtotal: number;
  deliveryFee: number;
  codFee: number;
  couponDiscount: number;
  total: number;
  freeDeliveryThreshold: number;
  amountNeededForFreeDelivery: number;
}
