import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('sales_shipments', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    shipment_number: { type: DataTypes.STRING(64), allowNull: false },
    sales_order_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'sales_orders', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    shipped_date: { type: DataTypes.DATE, allowNull: false },
    shipped_by: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    notes: { type: DataTypes.TEXT, allowNull: true },
    idempotency_key: { type: DataTypes.STRING(128), allowNull: false },
    request_hash: { type: DataTypes.STRING(64), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await queryInterface.addConstraint('sales_shipments', { fields: ['shipment_number'], type: 'unique', name: 'sales_shipments_shipment_number_unique' });
  await queryInterface.addConstraint('sales_shipments', { fields: ['idempotency_key'], type: 'unique', name: 'sales_shipments_idempotency_key_unique' });
  await queryInterface.addIndex('sales_shipments', ['sales_order_id', 'shipped_date'], { name: 'sales_shipments_order_date_idx' });
  await queryInterface.addIndex('sales_shipments', ['shipped_by'], { name: 'sales_shipments_shipped_by_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => { await queryInterface.dropTable('sales_shipments'); };
