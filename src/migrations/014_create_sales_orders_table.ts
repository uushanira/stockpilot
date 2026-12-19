import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('sales_orders', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    order_number: { type: DataTypes.STRING(64), allowNull: false },
    customer_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'customers', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    warehouse_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'warehouses', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    order_date: { type: DataTypes.DATE, allowNull: false },
    expected_delivery_date: { type: DataTypes.DATE, allowNull: true },
    status: { type: DataTypes.ENUM('DRAFT', 'CONFIRMED', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED'), allowNull: false, defaultValue: 'DRAFT' },
    subtotal: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
    total_amount: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
    notes: { type: DataTypes.TEXT, allowNull: true },
    created_by: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    confirmed_by: { type: DataTypes.UUID, allowNull: true, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    confirmed_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await queryInterface.addConstraint('sales_orders', { fields: ['order_number'], type: 'unique', name: 'sales_orders_order_number_unique' });
  await queryInterface.addIndex('sales_orders', ['customer_id', 'order_date'], { name: 'sales_orders_customer_date_idx' });
  await queryInterface.addIndex('sales_orders', ['warehouse_id', 'order_date'], { name: 'sales_orders_warehouse_date_idx' });
  await queryInterface.addIndex('sales_orders', ['status', 'order_date'], { name: 'sales_orders_status_date_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => { await queryInterface.dropTable('sales_orders'); };
