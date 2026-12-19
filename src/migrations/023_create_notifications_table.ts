import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (q: QueryInterface): Promise<void> => {
  await q.createTable('notifications', {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
    user_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    type: { type: DataTypes.STRING(64), allowNull: false }, title: { type: DataTypes.STRING(200), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false }, entity_type: { type: DataTypes.STRING(64), allowNull: true },
    entity_id: { type: DataTypes.UUID, allowNull: true }, is_read: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    read_at: { type: DataTypes.DATE, allowNull: true }, created_at: { type: DataTypes.DATE, allowNull: false }, updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await q.addIndex('notifications', ['user_id', 'is_read', 'created_at'], { name: 'notifications_user_read_created_idx' });
};
export const down = async (q: QueryInterface): Promise<void> => { await q.dropTable('notifications'); };
