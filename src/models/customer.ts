import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model } from 'sequelize';
import { sequelize } from '../config/database';

export class Customer extends Model<InferAttributes<Customer>, InferCreationAttributes<Customer>> {
  declare id: CreationOptional<string>;
  declare code: string;
  declare name: string;
  declare companyName: CreationOptional<string | null>;
  declare contactPerson: CreationOptional<string | null>;
  declare email: CreationOptional<string | null>;
  declare phone: CreationOptional<string | null>;
  declare address: CreationOptional<string | null>;
  declare city: CreationOptional<string | null>;
  declare state: CreationOptional<string | null>;
  declare country: CreationOptional<string | null>;
  declare postalCode: CreationOptional<string | null>;
  declare taxRegistrationNumber: CreationOptional<string | null>;
  declare paymentTermsDays: CreationOptional<number>;
  declare creditLimit: CreationOptional<string>;
  declare notes: CreationOptional<string | null>;
  declare isActive: CreationOptional<boolean>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Customer.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  code: {
    type: DataTypes.STRING(64), allowNull: false, unique: true,
    set(value: string) { this.setDataValue('code', value.trim().toUpperCase()); },
  },
  name: { type: DataTypes.STRING(160), allowNull: false },
  companyName: { type: DataTypes.STRING(160), allowNull: true, field: 'company_name' },
  contactPerson: { type: DataTypes.STRING(160), allowNull: true, field: 'contact_person' },
  email: {
    type: DataTypes.STRING(254), allowNull: true,
    set(value: string | null) { this.setDataValue('email', value === null ? null : value.trim().toLowerCase()); },
  },
  phone: { type: DataTypes.STRING(40), allowNull: true },
  address: { type: DataTypes.STRING(255), allowNull: true },
  city: { type: DataTypes.STRING(120), allowNull: true },
  state: { type: DataTypes.STRING(120), allowNull: true },
  country: { type: DataTypes.STRING(120), allowNull: true },
  postalCode: { type: DataTypes.STRING(32), allowNull: true, field: 'postal_code' },
  taxRegistrationNumber: { type: DataTypes.STRING(100), allowNull: true, field: 'tax_registration_number' },
  paymentTermsDays: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0, field: 'payment_terms_days' },
  creditLimit: { type: DataTypes.DECIMAL(15, 2), allowNull: false, defaultValue: '0.00', field: 'credit_limit' },
  notes: { type: DataTypes.TEXT, allowNull: true },
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'is_active' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize,
  tableName: 'customers',
  modelName: 'Customer',
  indexes: [
    { name: 'customers_is_active_country_idx', fields: ['is_active', 'country'] },
    { name: 'customers_name_idx', fields: ['name'] },
  ],
});
