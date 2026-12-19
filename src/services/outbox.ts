import { Op, Transaction } from 'sequelize';
import { OutboxEvent } from '../models/phase8';
import { getQueue, initializeQueues } from './queues';
import { AuditLog } from '../models/phase8';
import { currentRequestContext } from './request-context';

export const recordOutboxEvent = async (eventType: string, aggregateType: string, aggregateId: string, payload: Record<string, unknown>, transaction: Transaction): Promise<OutboxEvent> => OutboxEvent.create({ eventType, aggregateType, aggregateId, payload }, { transaction });

const forbiddenAuditKey = /password|token|authorization|credential|secret|smtp|card|cvv/i;
const safeAuditValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(safeAuditValue);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !forbiddenAuditKey.test(key))
    .map(([key, entry]) => [key, safeAuditValue(entry)]));
};

export const recordAuditLog = async (input: {
  userId?: string | null; action: string; entityType: string; entityId: string;
  previousValues?: Record<string, unknown> | null; newValues?: Record<string, unknown> | null; requestId?: string | null;
}, transaction: Transaction): Promise<AuditLog> => AuditLog.create({
  userId: input.userId ?? currentRequestContext().userId ?? null, action: input.action, entityType: input.entityType, entityId: input.entityId,
  previousValues: input.previousValues ? safeAuditValue(input.previousValues) as Record<string, unknown> : null,
  newValues: input.newValues ? safeAuditValue(input.newValues) as Record<string, unknown> : null,
  requestId: input.requestId ?? currentRequestContext().requestId,
  createdAt: new Date(),
}, { transaction });

// MySQL row locks make each event claim exclusive. Jobs use the event UUID as BullMQ jobId.
export const dispatchOutbox = async (batchSize = 100): Promise<number> => {
  initializeQueues();
  const queue = getQueue('business-check');
  if (!queue) return 0;
  let dispatched = 0;
  const events = await OutboxEvent.sequelize!.transaction(async (transaction) => {
    const pending = await OutboxEvent.findAll({ where: { status: 'PENDING', [Op.or]: [{ nextAttemptAt: null }, { nextAttemptAt: { [Op.lte]: new Date() } }] }, order: [['createdAt', 'ASC']], limit: batchSize, lock: transaction.LOCK.UPDATE, skipLocked: true, transaction });
    for (const event of pending) await event.update({ status: 'PROCESSING', attempts: event.attempts + 1 }, { transaction });
    return pending.map((event) => ({ id: event.id, type: event.eventType, attempts: event.attempts + 1, payload: event.payload }));
  });
  // Redis is touched only after the claim transaction commits.
  for (const event of events) {
    const target = event.type === 'INVENTORY_CHANGED' ? getQueue('low-stock')
      : event.type === 'INVOICE_CHANGED' ? getQueue('overdue-invoice')
        : event.type === 'EMAIL_DELIVERY' ? getQueue('email-delivery') : queue;
    try { await target!.add(event.type, { eventId: event.id, ...event.payload }, { jobId: event.id }); dispatched++; }
    catch (error) {
      const delay = Math.min(3600000, 1000 * (2 ** Math.min(event.attempts - 1, 10)));
      await OutboxEvent.update({ status: 'PENDING', nextAttemptAt: new Date(Date.now() + delay) }, { where: { id: event.id, status: 'PROCESSING' } });
      console.error(JSON.stringify({ level: 'error', component: 'outbox', eventId: event.id, error: error instanceof Error ? error.message : 'unknown' }));
    }
  }
  return dispatched;
};

export const recoverStuckOutbox = async (): Promise<number> => {
  const [count] = await OutboxEvent.update({ status: 'PENDING' }, { where: { status: 'PROCESSING', updatedAt: { [Op.lt]: new Date(Date.now() - 5 * 60_000) } } });
  return count;
};
