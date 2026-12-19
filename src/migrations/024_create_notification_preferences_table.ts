import { DataTypes, QueryInterface } from 'sequelize';
export const up = async (q: QueryInterface): Promise<void> => {
  await q.createTable('notification_preferences', {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
    user_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    notification_type: { type: DataTypes.STRING(64), allowNull: false }, email_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    in_app_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }, created_at: { type: DataTypes.DATE, allowNull: false }, updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await q.addConstraint('notification_preferences', { fields: ['user_id', 'notification_type'], type: 'unique', name: 'notification_preferences_user_type_unique' });
};
export const down = async (q: QueryInterface): Promise<void> => { await q.dropTable('notification_preferences'); };
