import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { Category } from './category';
import type { TaxRate } from './tax-rate';

export class Product extends Model<InferAttributes<Product>, InferCreationAttributes<Product>> {
  declare id: CreationOptional<string>;
  declare name: string;
  declare sku: string;
  declare description: CreationOptional<string | null>;
  declare categoryId: string;
  declare price: string;
  declare costPrice: string;
  declare taxRateId: CreationOptional<string | null>;
  declare reorderLevel: CreationOptional<number>;
  declare isActive: CreationOptional<boolean>;
  declare category?: NonAttribute<Category>;
  declare taxRate?: NonAttribute<TaxRate | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Product.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    name: { type: DataTypes.STRING(160), allowNull: false },
    sku: {
      type: DataTypes.STRING(64),
      allowNull: false,
      unique: true,
      set(value: string) {
        this.setDataValue('sku', value.trim().toUpperCase());
      },
    },
    description: { type: DataTypes.TEXT, allowNull: true },
    categoryId: { type: DataTypes.UUID, allowNull: false, field: 'category_id' },
    price: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    costPrice: { type: DataTypes.DECIMAL(12, 2), allowNull: false, field: 'cost_price' },
    taxRateId: { type: DataTypes.UUID, allowNull: true, field: 'tax_rate_id' },
    reorderLevel: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0, field: 'reorder_level' },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'is_active' },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: 'products', modelName: 'Product' },
);
