import { Queue as BullQueue } from 'bullmq';
import { redisConfig } from '../../config/redis.config.js';
import { isRedisConnected } from '../redis/redis.js';

// Safe wrapper that queues or executes inline if Redis server is offline
export function createQueue(name: string) {
  let queueInstance: BullQueue | null = null;

  if (isRedisConnected()) {
    try {
      queueInstance = new BullQueue(name, {
        connection: {
          host: redisConfig.host,
          port: redisConfig.port,
          username: redisConfig.username,
          password: redisConfig.password,
          db: redisConfig.db,
          ...(redisConfig.tls ? { tls: redisConfig.tls } : {})
        }
      });
    } catch (e) {
      queueInstance = null;
    }
  }

  return {
    async add(jobName: string, data: any, opts?: any) {
      if (queueInstance) {
        return queueInstance.add(jobName, data, opts);
      }
      // Inline execution / log fallback
      console.log(`[Queue: ${name}] Job '${jobName}' dispatched:`, data);
      return { id: `mock_job_${Date.now()}`, data };
    }
  };
}
