import { DataTypes, QueryInterface, literal } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('invoice_payments', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    payment_number: { type: DataTypes.STRING(64), allowNull: false },
    invoice_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'invoices', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    currency: { type: DataTypes.STRING(3), allowNull: false },
    payment_date: { type: DataTypes.DATE, allowNull: false },
    payment_method: { type: DataTypes.ENUM('CASH', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'UPI', 'OTHER'), allowNull: false },
    reference_number: { type: DataTypes.STRING(120), allowNull: true },
    idempotency_key: { type: DataTypes.STRING(128), allowNull: false },
    request_hash: { type: DataTypes.STRING(64), allowNull: false },
    notes: { type: DataTypes.TEXT, allowNull: true },
    recorded_by: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    created_at: { type: DataTypes.DATE, allowNull: false },
  });
  await queryInterface.addConstraint('invoice_payments', { fields: ['payment_number'], type: 'unique', name: 'invoice_payments_payment_number_unique' });
  await queryInterface.addConstraint('invoice_payments', { fields: ['idempotency_key'], type: 'unique', name: 'invoice_payments_idempotency_key_unique' });
  await queryInterface.addConstraint('invoice_payments', { fields: ['amount'], type: 'check', where: literal('amount > 0'), name: 'invoice_payments_amount_positive_check' });
  await queryInterface.addIndex('invoice_payments', ['invoice_id', 'payment_date'], { name: 'invoice_payments_invoice_date_idx' });
  await queryInterface.addIndex('invoice_payments', ['recorded_by'], { name: 'invoice_payments_recorded_by_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => { await queryInterface.dropTable('invoice_payments'); };
