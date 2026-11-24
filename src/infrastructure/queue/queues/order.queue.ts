import { createQueue } from '../queue.js';
import { QUEUE_NAMES } from '../queue.constants.js';

export const orderQueue = createQueue(QUEUE_NAMES.ORDER);

export async function dispatchOrderJob(orderId: string, action: 'CONFIRM' | 'SHIP' | 'CANCEL') {
  return orderQueue.add('process_order', { orderId, action, timestamp: new Date().toISOString() });
}
