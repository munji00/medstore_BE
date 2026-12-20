import { createQueue } from '../queue.js';
import { QUEUE_NAMES } from '../queue.constants.js';

export const mediaCleanupQueue = createQueue(QUEUE_NAMES.MEDIA_CLEANUP);

export interface MediaCleanupJobPayload {
  objectKeys: string[];
  reason: string;
  assetIds?: string[];
}

export async function dispatchMediaCleanupJob(payload: MediaCleanupJobPayload) {
  if (!payload.objectKeys || payload.objectKeys.length === 0) {
    return null;
  }

  return mediaCleanupQueue.add('delete_orphaned_r2_objects', payload, {
    attempts: 5,
    backoff: {
      type: 'exponential',
      delay: 15000
    },
    removeOnComplete: 200,
    removeOnFail: 100
  });
}
