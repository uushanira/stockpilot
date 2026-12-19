import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { Invoice } from './invoice';
import type { Product } from './product';
import type { SalesShipmentItem } from './sales-shipment-item';
import type { TaxRate } from './tax-rate';

export enum InvoiceDiscountType { Percentage = 'PERCENTAGE', Fixed = 'FIXED' }

export class InvoiceItem extends Model<InferAttributes<InvoiceItem>, InferCreationAttributes<InvoiceItem>> {
  declare id: CreationOptional<string>;
  declare invoiceId: string;
  declare salesShipmentItemId: string;
  declare taxRateId: CreationOptional<string | null>;
  declare productId: string;
  declare productNameSnapshot: string;
  declare productCodeSnapshot: string;
  declare quantity: number;
  declare unitPrice: string;
  declare discountType: CreationOptional<InvoiceDiscountType>;
  declare discountAmount: string;
  declare taxableAmount: string;
  declare taxRate: string;
  declare taxNameSnapshot: string;
  declare taxAmount: string;
  declare lineTotal: string;
  declare invoice?: NonAttribute<Invoice>;
  declare product?: NonAttribute<Product>;
  declare salesShipmentItem?: NonAttribute<SalesShipmentItem>;
  declare taxRateRecord?: NonAttribute<TaxRate>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

InvoiceItem.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  invoiceId: { type: DataTypes.UUID, allowNull: false, field: 'invoice_id' },
  salesShipmentItemId: { type: DataTypes.UUID, allowNull: false, field: 'sales_shipment_item_id' },
  taxRateId: { type: DataTypes.UUID, allowNull: true, field: 'tax_rate_id' },
  productId: { type: DataTypes.UUID, allowNull: false, field: 'product_id' },
  productNameSnapshot: { type: DataTypes.STRING(160), allowNull: false, field: 'product_name_snapshot' },
  productCodeSnapshot: { type: DataTypes.STRING(64), allowNull: false, field: 'product_code_snapshot' },
  quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  unitPrice: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'unit_price' },
  discountType: { type: DataTypes.ENUM(...Object.values(InvoiceDiscountType)), allowNull: false, defaultValue: InvoiceDiscountType.Fixed, field: 'discount_type' },
  discountAmount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'discount_amount' },
  taxableAmount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'taxable_amount' },
  taxRate: { type: DataTypes.DECIMAL(7, 4), allowNull: false, field: 'tax_rate' },
  taxNameSnapshot: { type: DataTypes.STRING(120), allowNull: false, defaultValue: 'Zero rated', field: 'tax_name_snapshot' },
  taxAmount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'tax_amount' },
  lineTotal: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'line_total' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, { sequelize, tableName: 'invoice_items', modelName: 'InvoiceItem', indexes: [{ name: 'invoice_items_invoice_shipment_item_unique', unique: true, fields: ['invoice_id', 'sales_shipment_item_id'] }] });
