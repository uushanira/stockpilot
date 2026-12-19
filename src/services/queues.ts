import { createRequire } from 'node:module';
import { env } from '../config/env';

const loadModule = createRequire(__filename);
type RedisClient = { on(event: string, cb: (error: Error) => void): void; quit(): Promise<unknown> };
let connection: RedisClient | undefined;
let queues: Record<string, { add(name: string, data: unknown, options?: Record<string, unknown>): Promise<unknown>; close(): Promise<void> }> = {};
export const queueNames = ['low-stock', 'overdue-invoice', 'email-delivery', 'business-check'] as const;

export const initializeQueues = (): void => {
  if (!env.QUEUE_ENABLED || Object.keys(queues).length) return;
  try {
    const Redis = loadModule('ioredis') as new (options: Record<string, unknown>) => RedisClient;
    const { Queue } = loadModule('bullmq') as { Queue: new (name: string, options: Record<string, unknown>) => typeof queues[string] };
    connection = new Redis({ host: env.REDIS_HOST, port: env.REDIS_PORT, password: env.REDIS_PASSWORD || undefined, db: env.REDIS_DB, maxRetriesPerRequest: null, lazyConnect: false });
    connection.on('error', (error) => console.error(JSON.stringify({ level: 'error', component: 'redis', message: 'Redis connection error', error: error.message })));
    queues = Object.fromEntries(queueNames.map((name) => [name, new Queue(name, { connection, prefix: env.QUEUE_PREFIX, defaultJobOptions: { attempts: 5, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: { age: 86400, count: 1000 }, removeOnFail: { age: 604800, count: 5000 } } })]));
  } catch (error) { console.error(JSON.stringify({ level: 'error', component: 'queues', message: 'Unable to initialize BullMQ', error: error instanceof Error ? error.message : 'unknown' })); throw error; }
};
export const getQueue = (name: typeof queueNames[number]) => queues[name];
export const closeQueues = async (): Promise<void> => { await Promise.all(Object.values(queues).map((queue) => queue.close())); queues = {}; if (connection) await connection.quit(); connection = undefined; };
