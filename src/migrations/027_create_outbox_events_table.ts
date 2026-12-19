import { DataTypes, QueryInterface } from 'sequelize';
export const up = async (q: QueryInterface): Promise<void> => {
  await q.createTable('outbox_events', {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false }, event_type: { type: DataTypes.STRING(100), allowNull: false },
    aggregate_type: { type: DataTypes.STRING(64), allowNull: false }, aggregate_id: { type: DataTypes.UUID, allowNull: false }, payload: { type: DataTypes.JSON, allowNull: false },
    status: { type: DataTypes.ENUM('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED'), allowNull: false, defaultValue: 'PENDING' },
    attempts: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 }, next_attempt_at: { type: DataTypes.DATE, allowNull: true },
    processed_at: { type: DataTypes.DATE, allowNull: true }, created_at: { type: DataTypes.DATE, allowNull: false }, updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await q.addIndex('outbox_events', ['status', 'next_attempt_at', 'created_at'], { name: 'outbox_events_dispatch_idx' });
};
export const down = async (q: QueryInterface): Promise<void> => { await q.dropTable('outbox_events'); };
