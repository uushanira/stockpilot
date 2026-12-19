import { DataTypes, QueryInterface, literal } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('invoice_items', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    invoice_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'invoices', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    sales_shipment_item_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'sales_shipment_items', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    tax_rate_id: { type: DataTypes.UUID, allowNull: true, references: { model: 'tax_rates', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    product_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'products', key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' },
    product_name_snapshot: { type: DataTypes.STRING(160), allowNull: false },
    product_code_snapshot: { type: DataTypes.STRING(64), allowNull: false },
    quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    unit_price: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    discount_type: { type: DataTypes.ENUM('PERCENTAGE', 'FIXED'), allowNull: false, defaultValue: 'FIXED' },
    discount_amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    taxable_amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    tax_rate: { type: DataTypes.DECIMAL(7, 4), allowNull: false },
    tax_name_snapshot: { type: DataTypes.STRING(120), allowNull: false, defaultValue: 'Zero rated' },
    tax_amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    line_total: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await queryInterface.addConstraint('invoice_items', { fields: ['invoice_id', 'sales_shipment_item_id'], type: 'unique', name: 'invoice_items_invoice_shipment_item_unique' });
  await queryInterface.addConstraint('invoice_items', { fields: ['tax_rate'], type: 'check', where: literal('tax_rate >= 0 AND tax_rate <= 100'), name: 'invoice_items_tax_rate_range_check' });
  await queryInterface.addIndex('invoice_items', ['product_id'], { name: 'invoice_items_product_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => { await queryInterface.dropTable('invoice_items'); };
