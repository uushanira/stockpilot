import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('goods_receipts', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    receipt_number: { type: DataTypes.STRING(64), allowNull: false },
    purchase_order_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'purchase_orders', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    received_date: { type: DataTypes.DATE, allowNull: false },
    received_by: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    notes: { type: DataTypes.TEXT, allowNull: true },
    idempotency_key: { type: DataTypes.STRING(128), allowNull: false },
    request_hash: { type: DataTypes.STRING(64), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.addConstraint('goods_receipts', { fields: ['receipt_number'], type: 'unique', name: 'goods_receipts_receipt_number_unique' });
  await queryInterface.addConstraint('goods_receipts', { fields: ['idempotency_key'], type: 'unique', name: 'goods_receipts_idempotency_key_unique' });
  await queryInterface.addIndex('goods_receipts', ['purchase_order_id', 'received_date'], { name: 'goods_receipts_order_date_idx' });
  await queryInterface.addIndex('goods_receipts', ['received_by'], { name: 'goods_receipts_received_by_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.dropTable('goods_receipts');
};
