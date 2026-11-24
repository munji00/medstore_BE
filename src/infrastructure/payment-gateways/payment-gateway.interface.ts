export interface IPaymentOrder {
  orderId: string;
  amount: number;
  currency: string;
  receipt: string;
}

export interface IPaymentVerification {
  paymentId: string;
  orderId: string;
  signature: string;
}

export interface IPaymentGateway {
  createOrder(amount: number, receiptId: string): Promise<IPaymentOrder>;
  verifyPayment(verification: IPaymentVerification): Promise<boolean>;
  refund(paymentId: string, amount: number, reason?: string): Promise<{ refundId: string; status: string }>;
}
