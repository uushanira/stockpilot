import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('purchase_orders', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    order_number: { type: DataTypes.STRING(64), allowNull: false },
    supplier_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'suppliers', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    warehouse_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'warehouses', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    order_date: { type: DataTypes.DATE, allowNull: false },
    expected_delivery_date: { type: DataTypes.DATE, allowNull: true },
    status: { type: DataTypes.ENUM('DRAFT', 'APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'), allowNull: false, defaultValue: 'DRAFT' },
    subtotal: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
    total_amount: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
    notes: { type: DataTypes.TEXT, allowNull: true },
    created_by: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    approved_by: { type: DataTypes.UUID, allowNull: true, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    approved_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.addConstraint('purchase_orders', { fields: ['order_number'], type: 'unique', name: 'purchase_orders_order_number_unique' });
  await queryInterface.addIndex('purchase_orders', ['supplier_id', 'order_date'], { name: 'purchase_orders_supplier_date_idx' });
  await queryInterface.addIndex('purchase_orders', ['warehouse_id', 'order_date'], { name: 'purchase_orders_warehouse_date_idx' });
  await queryInterface.addIndex('purchase_orders', ['status', 'order_date'], { name: 'purchase_orders_status_date_idx' });
  await queryInterface.addIndex('purchase_orders', ['expected_delivery_date'], { name: 'purchase_orders_expected_delivery_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.dropTable('purchase_orders');
};
