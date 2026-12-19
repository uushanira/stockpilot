import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('suppliers', {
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
    notes: { type: DataTypes.TEXT, allowNull: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.addConstraint('suppliers', {
    fields: ['code'], type: 'unique', name: 'suppliers_code_unique',
  });
  await queryInterface.addIndex('suppliers', ['is_active', 'country'], { name: 'suppliers_is_active_country_idx' });
  await queryInterface.addIndex('suppliers', ['name'], { name: 'suppliers_name_idx' });
  await queryInterface.addIndex('suppliers', ['email'], { name: 'suppliers_email_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.dropTable('suppliers');
};
