import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('purchase_order_items', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    purchase_order_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'purchase_orders', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    product_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'products', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    ordered_quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    received_quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    unit_price: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
    line_total: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.addConstraint('purchase_order_items', { fields: ['purchase_order_id', 'product_id'], type: 'unique', name: 'purchase_order_items_order_product_unique' });
  await queryInterface.addIndex('purchase_order_items', ['product_id'], { name: 'purchase_order_items_product_idx' });
  await queryInterface.addIndex('purchase_order_items', ['purchase_order_id', 'id'], { name: 'purchase_order_items_order_id_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.dropTable('purchase_order_items');
};
