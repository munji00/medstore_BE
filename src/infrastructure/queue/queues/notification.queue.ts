import { createQueue } from '../queue.js';
import { QUEUE_NAMES } from '../queue.constants.js';

export const notificationQueue = createQueue(QUEUE_NAMES.NOTIFICATION);

export async function dispatchNotificationJob(payload: { channel: 'SMS' | 'EMAIL'; recipient: string; message: string }) {
  return notificationQueue.add('send_notification', payload);
}
