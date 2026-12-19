import { DataTypes, Op, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('customers', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    code: { type: DataTypes.STRING(64), allowNull: false },
    name: { type: DataTypes.STRING(160), allowNull: false },
    company_name: { type: DataTypes.STRING(160), allowNull: true },
    contact_person: { type: DataTypes.STRING(160), allowNull: true },
    email: { type: DataTypes.STRING(254), allowNull: true },
    phone: { type: DataTypes.STRING(40), allowNull: true },
    address: { type: DataTypes.STRING(255), allowNull: true },
    city: { type: DataTypes.STRING(120), allowNull: true },
    state: { type: DataTypes.STRING(120), allowNull: true },
    country: { type: DataTypes.STRING(120), allowNull: true },
    postal_code: { type: DataTypes.STRING(32), allowNull: true },
    tax_registration_number: { type: DataTypes.STRING(100), allowNull: true },
    payment_terms_days: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    credit_limit: { type: DataTypes.DECIMAL(15, 2), allowNull: false, defaultValue: '0.00' },
    notes: { type: DataTypes.TEXT, allowNull: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.addConstraint('customers', {
    fields: ['code'], type: 'unique', name: 'customers_code_unique',
  });
  await queryInterface.addConstraint('customers', {
    fields: ['credit_limit'],
    type: 'check',
    name: 'customers_credit_limit_nonnegative',
    where: { credit_limit: { [Op.gte]: 0 } },
  });
  await queryInterface.addIndex('customers', ['is_active', 'country'], { name: 'customers_is_active_country_idx' });
  await queryInterface.addIndex('customers', ['name'], { name: 'customers_name_idx' });
  await queryInterface.addIndex('customers', ['email'], { name: 'customers_email_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.dropTable('customers');
};
