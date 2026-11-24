export interface ShippingEstimate {
  pincode: string;
  isDeliverable: boolean;
  estimatedDays: number;
  expectedDeliveryDate: string;
  courier: string;
  deliveryFee: number;
  freeDeliveryThreshold: number;
  codAvailable: boolean;
}
