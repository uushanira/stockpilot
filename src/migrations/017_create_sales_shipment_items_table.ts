import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('sales_shipment_items', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    sales_shipment_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'sales_shipments', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    sales_order_item_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'sales_order_items', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    shipped_quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await queryInterface.addConstraint('sales_shipment_items', { fields: ['sales_shipment_id', 'sales_order_item_id'], type: 'unique', name: 'sales_shipment_items_shipment_order_item_unique' });
  await queryInterface.addIndex('sales_shipment_items', ['sales_order_item_id'], { name: 'sales_shipment_items_order_item_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => { await queryInterface.dropTable('sales_shipment_items'); };
