import { createQueue } from '../queue.js';
import { QUEUE_NAMES } from '../queue.constants.js';

export const emailQueue = createQueue(QUEUE_NAMES.EMAIL);

export async function dispatchEmailJob(payload: { to: string; subject: string; template: string; context: any }) {
  return emailQueue.add('send_email', payload);
}
