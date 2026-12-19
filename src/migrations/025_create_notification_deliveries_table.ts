import { DataTypes, QueryInterface } from 'sequelize';
export const up = async (q: QueryInterface): Promise<void> => {
  await q.createTable('notification_deliveries', {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
    notification_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'notifications', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    channel: { type: DataTypes.ENUM('IN_APP', 'EMAIL'), allowNull: false }, recipient: { type: DataTypes.STRING(254), allowNull: false },
    status: { type: DataTypes.ENUM('PENDING', 'SENT', 'FAILED'), allowNull: false, defaultValue: 'PENDING' }, attempts: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    sent_at: { type: DataTypes.DATE, allowNull: true }, error_message: { type: DataTypes.TEXT, allowNull: true }, deduplication_key: { type: DataTypes.STRING(191), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false }, updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await q.addConstraint('notification_deliveries', { fields: ['deduplication_key', 'channel'], type: 'unique', name: 'notification_deliveries_dedupe_channel_unique' });
  await q.addIndex('notification_deliveries', ['status', 'created_at'], { name: 'notification_deliveries_status_created_idx' });
};
export const down = async (q: QueryInterface): Promise<void> => { await q.dropTable('notification_deliveries'); };
