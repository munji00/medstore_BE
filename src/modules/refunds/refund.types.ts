export interface ReturnRequestDto {
  id?: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerMobile: string;
  productId: string;
  productName: string;
  productImage: string;
  type: 'Return' | 'Replacement';
  reason: string;
  description?: string;
  photos?: string[];
  bankDetails?: {
    accountNumber: string;
    ifsc: string;
    beneficiaryName: string;
  };
  refundMethod: 'Source' | 'Bank' | 'StoreCredit';
  status: 'Requested' | 'Approved' | 'Picked up' | 'Inspected' | 'Refund issued' | 'Rejected';
  createdAt: string;
}
