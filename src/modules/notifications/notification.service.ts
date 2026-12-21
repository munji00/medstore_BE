import { NotificationDto } from './notification.types.js';
// Notification queue disabled while no notification worker is running:
// import { notificationQueue } from '../../infrastructure/queue/queues/notification.queue.js';

const memoryNotifications: NotificationDto[] = [
  {
    id: 'notif_1',
    userId: 'usr_1',
    type: 'ORDER_UPDATE',
    title: 'Order Delivered',
    message: 'Your order ORD-98239 has been successfully delivered.',
    read: true,
    createdAt: '2026-11-21T15:00:00Z'
  }
];

export class NotificationService {
  async getUserNotifications(userId: string) {
    return memoryNotifications.filter(n => n.userId === userId);
  }

  async sendNotification(data: Omit<NotificationDto, 'id' | 'read' | 'createdAt'>) {
    const notif: NotificationDto = {
      ...data,
      id: `notif_${Date.now()}`,
      read: false,
      createdAt: new Date().toISOString()
    };
    memoryNotifications.unshift(notif);

    // Notification queue dispatch disabled while worker is stopped:
    // try {
    //   await notificationQueue.add('send-notification', notif);
    // } catch (e) {}

    return notif;
  }
}
