import { sequelize } from '../../src/config/database';
import { AuditLog, OutboxEvent } from '../../src/models/phase8';

type TestTransaction = { LOCK: { UPDATE: string } };

export const mockPhase8Persistence = (transaction: TestTransaction = { LOCK: { UPDATE: 'UPDATE' } }) => {
  jest.spyOn(sequelize.connectionManager, 'getConnection').mockRejectedValue(new Error('Unexpected MySQL access in a mocked test'));
  jest.spyOn(sequelize, 'transaction').mockImplementation(((callback: (tx: TestTransaction) => Promise<unknown>) => callback(transaction)) as never);
  const auditCreate = jest.spyOn(AuditLog, 'create').mockImplementation(async (values) => AuditLog.build(values as never));
  const outboxCreate = jest.spyOn(OutboxEvent, 'create').mockImplementation(async (values) => OutboxEvent.build(values as never));
  return { transaction, auditCreate, outboxCreate };
};
