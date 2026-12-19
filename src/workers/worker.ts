import { createRequire } from 'node:module';
import { env } from '../config/env';
import { sequelize } from '../config/database';
import { closeQueues, getQueue, initializeQueues } from '../services/queues';
import { dispatchOutbox, recoverStuckOutbox } from '../services/outbox';
import { createOverdueInvoiceReminders, reconcileAllLowStock, reconcileLowStockInventory, sendNotificationEmail } from '../services/notifications';
import { OutboxEvent } from '../models/phase8';

const loadModule = createRequire(__filename);
type Job = { name: string; data: Record<string, unknown> };
type WorkerHandle = { close(): Promise<void>; on(event: string, callback: (...args: unknown[]) => void): void };
type WorkerCtor = new (name: string, processor: (job: Job) => Promise<void>, options: Record<string, unknown>) => WorkerHandle;
type RedisCtor = new (options: Record<string, unknown>) => { quit(): Promise<unknown>; on(event: string, callback: (error: Error) => void): void };

const redisOptions = () => ({ host: env.REDIS_HOST, port: env.REDIS_PORT, password: env.REDIS_PASSWORD || undefined, db: env.REDIS_DB, maxRetriesPerRequest: null });
const logError = (component: string, error: unknown): void => console.error(JSON.stringify({ level: 'error', component, errorType: error instanceof Error ? error.name : 'UnexpectedError' }));
const acknowledgeOutboxEvent = async (job: Job): Promise<void> => {
  const eventId = typeof job.data.eventId === 'string' ? job.data.eventId : undefined;
  if (eventId) await OutboxEvent.update({ status: 'PROCESSED', processedAt: new Date() }, { where: { id: eventId, status: 'PROCESSING' } });
};

const main = async (): Promise<void> => {
  if (!env.QUEUE_ENABLED) throw new Error('Set QUEUE_ENABLED=true to start the worker');
  await sequelize.authenticate();
  initializeQueues();
  const { Worker } = loadModule('bullmq') as { Worker: WorkerCtor };
  const Redis = loadModule('ioredis') as RedisCtor;
  const connection = new Redis({ ...redisOptions(), maxRetriesPerRequest: null });
  connection.on('error', (error) => logError('redis-worker', error));
  const workerOptions = { connection, prefix: env.QUEUE_PREFIX, concurrency: env.WORKER_CONCURRENCY };

  const workers: WorkerHandle[] = [
    new Worker('low-stock', async (job) => {
      if (job.name === 'INVENTORY_CHANGED') await reconcileLowStockInventory(String(job.data.inventoryId));
      else if (job.name === 'SCHEDULE_LOW_STOCK_RECONCILIATION') await reconcileAllLowStock();
      else throw new Error(`Unsupported low-stock job ${job.name}`);
      await acknowledgeOutboxEvent(job);
    }, workerOptions),
    new Worker('overdue-invoice', async (job) => {
      if (job.name === 'INVOICE_CHANGED' || job.name === 'SCHEDULE_OVERDUE_RECONCILIATION') {
        await createOverdueInvoiceReminders(env.OVERDUE_REMINDER_INTERVAL_DAYS);
      } else throw new Error(`Unsupported overdue-invoice job ${job.name}`);
      await acknowledgeOutboxEvent(job);
    }, workerOptions),
    new Worker('email-delivery', async (job) => {
      if (job.name !== 'EMAIL_DELIVERY') throw new Error(`Unsupported email job ${job.name}`);
      await sendNotificationEmail(String(job.data.deliveryId));
      await acknowledgeOutboxEvent(job);
    }, workerOptions),
    new Worker('business-check', async (job) => {
      if (job.name === 'INVOICE_CHANGED') await createOverdueInvoiceReminders(env.OVERDUE_REMINDER_INTERVAL_DAYS);
      else if (job.name === 'INVENTORY_CHANGED') await reconcileLowStockInventory(String(job.data.inventoryId));
      else if (['PURCHASE_ORDER_CHANGED', 'PURCHASE_ORDER_RECEIVED', 'SALES_ORDER_CHANGED', 'BUSINESS_PARTNER_CHANGED', 'CATEGORY_CHANGED', 'PRODUCT_CHANGED', 'WAREHOUSE_CHANGED', 'COMPANY_SETTINGS_CHANGED', 'TAX_RATE_CHANGED'].includes(job.name)) {
        console.info(JSON.stringify({ level: 'info', component: 'business-check', message: 'Business event accepted', eventType: job.name, eventId: String(job.data.eventId ?? '') }));
      }
      else throw new Error(`Unsupported business-check job ${job.name}`);
      await acknowledgeOutboxEvent(job);
    }, workerOptions),
  ];
  for (const [index, worker] of workers.entries()) {
    const name = ['low-stock', 'overdue-invoice', 'email-delivery', 'business-check'][index];
    worker.on('failed', (...args) => {
      const [job, error] = args as [{ id?: string; data?: Record<string, unknown>; attemptsMade?: number; opts?: { attempts?: number }; remove?: () => Promise<void> } | undefined, unknown];
      logError(`worker-${name}`, error);
      if (job?.id && job.data?.eventId === job.id && (job.attemptsMade ?? 0) >= (job.opts?.attempts ?? 5)) {
        const delay = Math.min(3600000, 1000 * (2 ** Math.min((job.attemptsMade ?? 1) - 1, 10)));
        void OutboxEvent.update({ status: 'PENDING', nextAttemptAt: new Date(Date.now() + delay) }, { where: { id: job.id, status: 'PROCESSING' } })
          .then(() => job.remove?.())
          .catch((failure) => logError('outbox-failed-job-recovery', failure));
      }
    });
    worker.on('error', (error) => logError(`worker-${name}`, error));
  }

  const businessQueue = getQueue('business-check');
  const lowStockQueue = getQueue('low-stock');
  const overdueQueue = getQueue('overdue-invoice');
  await lowStockQueue?.add('SCHEDULE_LOW_STOCK_RECONCILIATION', {}, { repeat: { every: 60 * 60 * 1000 }, jobId: 'low-stock-hourly' });
  await overdueQueue?.add('SCHEDULE_OVERDUE_RECONCILIATION', {}, { repeat: { pattern: '0 2 * * *', tz: env.NOTIFICATION_TIMEZONE }, jobId: 'overdue-daily' });
  void businessQueue;

  let dispatchBusy = false;
  const dispatchTimer = setInterval(() => {
    if (dispatchBusy) return;
    dispatchBusy = true;
    void dispatchOutbox().catch((error) => logError('outbox-dispatch', error)).finally(() => { dispatchBusy = false; });
  }, 2000);
  const recoveryTimer = setInterval(() => { void recoverStuckOutbox().catch((error) => logError('outbox-recovery', error)); }, 60_000);
  console.info(JSON.stringify({ level: 'info', component: 'worker', message: 'Workers started', queues: 4 }));

  let closing: Promise<void> | undefined;
  const shutdown = (): Promise<void> => {
    if (closing) return closing;
    closing = (async () => {
      clearInterval(dispatchTimer); clearInterval(recoveryTimer);
      await Promise.all(workers.map((worker) => worker.close()));
      await connection.quit(); await closeQueues(); await sequelize.close();
      console.info(JSON.stringify({ level: 'info', component: 'worker', message: 'Workers stopped cleanly' }));
    })();
    return closing;
  };
  process.once('SIGINT', () => { void shutdown().catch((error) => { logError('worker-shutdown', error); process.exitCode = 1; }); });
  process.once('SIGTERM', () => { void shutdown().catch((error) => { logError('worker-shutdown', error); process.exitCode = 1; }); });
};

void main().catch(async (error) => {
  logError('worker-startup', error);
  await closeQueues().catch((closeError) => logError('queue-shutdown', closeError));
  await sequelize.close().catch((closeError) => logError('database-shutdown', closeError));
  process.exitCode = 1;
});
