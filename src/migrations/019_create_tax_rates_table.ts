import { DataTypes, QueryInterface, literal } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('tax_rates', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    name: { type: DataTypes.STRING(120), allowNull: false, unique: true },
    rate: { type: DataTypes.DECIMAL(7, 4), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });
  await queryInterface.addConstraint('tax_rates', {
    fields: ['rate'], type: 'check', where: literal('rate >= 0 AND rate <= 100'), name: 'tax_rates_rate_range_check',
  });
  await queryInterface.addIndex('tax_rates', ['is_active', 'name'], { name: 'tax_rates_active_name_idx' });
  await queryInterface.addColumn('products', 'tax_rate_id', {
    type: DataTypes.UUID,
    allowNull: true,
    references: { model: 'tax_rates', key: 'id' },
    onUpdate: 'CASCADE',
    onDelete: 'RESTRICT',
  });
  await queryInterface.addIndex('products', ['tax_rate_id'], { name: 'products_tax_rate_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.removeIndex('products', 'products_tax_rate_idx');
  await queryInterface.removeColumn('products', 'tax_rate_id');
  await queryInterface.dropTable('tax_rates');
};
