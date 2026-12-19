import { DataTypes, QueryInterface, literal } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('sales_order_items', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    sales_order_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'sales_orders', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    product_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'products', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    ordered_quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    reserved_quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    fulfilled_quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    unit_price: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
    line_total: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await queryInterface.addConstraint('sales_order_items', { fields: ['sales_order_id', 'product_id'], type: 'unique', name: 'sales_order_items_order_product_unique' });
  await queryInterface.addConstraint('sales_order_items', {
    fields: ['ordered_quantity', 'reserved_quantity', 'fulfilled_quantity'],
    type: 'check',
    where: literal('reserved_quantity <= ordered_quantity AND fulfilled_quantity <= reserved_quantity'),
    name: 'sales_order_items_quantities_check',
  });
  await queryInterface.addIndex('sales_order_items', ['product_id'], { name: 'sales_order_items_product_idx' });
  await queryInterface.addIndex('sales_order_items', ['sales_order_id', 'id'], { name: 'sales_order_items_order_id_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => { await queryInterface.dropTable('sales_order_items'); };
