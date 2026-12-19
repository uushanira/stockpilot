import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('invoices', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    invoice_number: { type: DataTypes.STRING(64), allowNull: false },
    sales_order_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'sales_orders', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    sales_shipment_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'sales_shipments', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    customer_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'customers', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    invoice_date: { type: DataTypes.DATE, allowNull: false },
    due_date: { type: DataTypes.DATE, allowNull: false },
    currency: { type: DataTypes.STRING(3), allowNull: false },
    subtotal: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    discount_amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    taxable_amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    tax_amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    total_amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    paid_amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, defaultValue: 0 },
    balance_amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    status: { type: DataTypes.ENUM('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'), allowNull: false, defaultValue: 'DRAFT' },
    notes: { type: DataTypes.TEXT, allowNull: true },
    billing_address_snapshot: { type: DataTypes.JSON, allowNull: false },
    company_details_snapshot: { type: DataTypes.JSON, allowNull: false },
    created_by: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    issued_at: { type: DataTypes.DATE, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await queryInterface.addConstraint('invoices', { fields: ['invoice_number'], type: 'unique', name: 'invoices_invoice_number_unique' });
  await queryInterface.addIndex('invoices', ['customer_id', 'invoice_date'], { name: 'invoices_customer_date_idx' });
  await queryInterface.addIndex('invoices', ['status', 'due_date'], { name: 'invoices_status_due_date_idx' });
  await queryInterface.addIndex('invoices', ['invoice_date'], { name: 'invoices_invoice_date_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => { await queryInterface.dropTable('invoices'); };
