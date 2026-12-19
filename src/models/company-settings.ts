import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model } from 'sequelize';
import { sequelize } from '../config/database';

export class CompanySettings extends Model<InferAttributes<CompanySettings>, InferCreationAttributes<CompanySettings>> {
  declare id: CreationOptional<string>;
  declare singletonKey: CreationOptional<number>;
  declare companyName: string;
  declare address: CreationOptional<string | null>;
  declare city: CreationOptional<string | null>;
  declare state: CreationOptional<string | null>;
  declare country: CreationOptional<string | null>;
  declare postalCode: CreationOptional<string | null>;
  declare email: CreationOptional<string | null>;
  declare phone: CreationOptional<string | null>;
  declare taxRegistrationNumber: CreationOptional<string | null>;
  declare currency: CreationOptional<string>;
  declare invoicePrefix: CreationOptional<string>;
  declare defaultPaymentTermsDays: CreationOptional<number>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

CompanySettings.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  singletonKey: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 1, unique: true, field: 'singleton_key' },
  companyName: { type: DataTypes.STRING(160), allowNull: false, field: 'company_name' },
  address: { type: DataTypes.STRING(255), allowNull: true },
  city: { type: DataTypes.STRING(120), allowNull: true },
  state: { type: DataTypes.STRING(120), allowNull: true },
  country: { type: DataTypes.STRING(120), allowNull: true },
  postalCode: { type: DataTypes.STRING(32), allowNull: true, field: 'postal_code' },
  email: { type: DataTypes.STRING(254), allowNull: true },
  phone: { type: DataTypes.STRING(40), allowNull: true },
  taxRegistrationNumber: { type: DataTypes.STRING(100), allowNull: true, field: 'tax_registration_number' },
  currency: { type: DataTypes.STRING(3), allowNull: false, defaultValue: 'USD' },
  invoicePrefix: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'INV', field: 'invoice_prefix' },
  defaultPaymentTermsDays: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 30, field: 'default_payment_terms_days' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, { sequelize, tableName: 'company_settings', modelName: 'CompanySettings' });
