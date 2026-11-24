export interface NotificationDto {
  id: string;
  userId: string;
  type: 'ORDER_UPDATE' | 'PROMO' | 'SYSTEM';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}
