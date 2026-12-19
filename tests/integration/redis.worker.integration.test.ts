import { randomUUID } from 'node:crypto';
import IORedis from 'ioredis';
import { Queue, Worker } from 'bullmq';

const enabled = process.env.STOCKPILOT_REDIS_INTEGRATION === '1'
  && process.env.NODE_ENV === 'test'
  && process.env.REDIS_DB === '15'
  && /^stockpilot-test-[A-Za-z0-9_-]{12,}$/.test(process.env.STOCKPILOT_REDIS_TEST_PREFIX ?? '');
const redisDescribe = enabled ? describe : describe.skip;

redisDescribe('BullMQ worker integration (isolated Redis database and prefix)', () => {
  const suffix = randomUUID();
  const queueName = `worker-integration-${suffix}`;
  const prefix = `${process.env.STOCKPILOT_REDIS_TEST_PREFIX}-${suffix}`;
  const connectionOptions = { host: process.env.REDIS_HOST ?? '127.0.0.1', port: Number(process.env.REDIS_PORT ?? 6379), password: process.env.REDIS_PASSWORD || undefined, db: 15, maxRetriesPerRequest: null };
  let queueConnection: IORedis;
  let workerConnection: IORedis;
  let queue: Queue;
  let worker: Worker;

  beforeAll(() => { queueConnection = new IORedis(connectionOptions); queue = new Queue(queueName, { connection: queueConnection, prefix, defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 25 }, removeOnComplete: false } }); });
  afterAll(async () => {
    if (worker) await worker.close();
    if (queue) { await queue.obliterate({ force: true }); await queue.close(); }
    if (workerConnection) await workerConnection.quit();
    if (queueConnection) await queueConnection.quit();
  });

  it('retries a failed processor and completes the same idempotent job', async () => {
    let attempts = 0;
    workerConnection = new IORedis(connectionOptions);
    worker = new Worker(queueName, async (job) => {
      if (job.id !== 'retryable-event') throw new Error('Unexpected job id');
      attempts++;
      if (attempts < 3) throw new Error('transient worker failure');
      return { processed: true };
    }, { connection: workerConnection, prefix, concurrency: 1 });
    const job = await queue.add('integration-event', { safe: true }, { jobId: 'retryable-event' });
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline && await job.getState() !== 'completed') await new Promise((resolve) => setTimeout(resolve, 25));
    expect(await job.getState()).toBe('completed');
    expect(attempts).toBe(3);
    expect(await queue.add('integration-event', { safe: true }, { jobId: 'retryable-event' })).toMatchObject({ id: 'retryable-event' });
  });
});
