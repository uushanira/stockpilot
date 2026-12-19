import { DataTypes, QueryInterface } from 'sequelize';
export const up = async (q: QueryInterface): Promise<void> => {
  await q.createTable('audit_logs', {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
    user_id: { type: DataTypes.UUID, allowNull: true, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    action: { type: DataTypes.STRING(100), allowNull: false }, entity_type: { type: DataTypes.STRING(64), allowNull: false }, entity_id: { type: DataTypes.UUID, allowNull: false },
    previous_values: { type: DataTypes.JSON, allowNull: true }, new_values: { type: DataTypes.JSON, allowNull: true }, request_id: { type: DataTypes.STRING(128), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
  });
  await q.addIndex('audit_logs', ['entity_type', 'entity_id', 'created_at'], { name: 'audit_logs_entity_created_idx' });
  await q.addIndex('audit_logs', ['user_id', 'created_at'], { name: 'audit_logs_user_created_idx' });
};
export const down = async (q: QueryInterface): Promise<void> => { await q.dropTable('audit_logs'); };
