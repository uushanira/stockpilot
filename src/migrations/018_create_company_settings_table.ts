import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('company_settings', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    singleton_key: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 1, unique: true },
    company_name: { type: DataTypes.STRING(160), allowNull: false },
    address: { type: DataTypes.STRING(255), allowNull: true },
    city: { type: DataTypes.STRING(120), allowNull: true },
    state: { type: DataTypes.STRING(120), allowNull: true },
    country: { type: DataTypes.STRING(120), allowNull: true },
    postal_code: { type: DataTypes.STRING(32), allowNull: true },
    email: { type: DataTypes.STRING(254), allowNull: true },
    phone: { type: DataTypes.STRING(40), allowNull: true },
    tax_registration_number: { type: DataTypes.STRING(100), allowNull: true },
    currency: { type: DataTypes.STRING(3), allowNull: false, defaultValue: 'USD' },
    invoice_prefix: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'INV' },
    default_payment_terms_days: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 30 },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => { await queryInterface.dropTable('company_settings'); };
