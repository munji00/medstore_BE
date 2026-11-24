export interface CreatePaymentIntentDto {
  orderId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
}

export interface PaymentVerificationDto {
  orderId: string;
  paymentId: string;
  signature?: string;
}
