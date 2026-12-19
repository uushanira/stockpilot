import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('goods_receipt_items', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    goods_receipt_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'goods_receipts', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    purchase_order_item_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'purchase_order_items', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    received_quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.addConstraint('goods_receipt_items', { fields: ['goods_receipt_id', 'purchase_order_item_id'], type: 'unique', name: 'goods_receipt_items_receipt_order_item_unique' });
  await queryInterface.addIndex('goods_receipt_items', ['purchase_order_item_id'], { name: 'goods_receipt_items_order_item_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.dropTable('goods_receipt_items');
};
