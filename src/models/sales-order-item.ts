import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { Product } from './product';
import type { SalesOrder } from './sales-order';
import type { SalesShipmentItem } from './sales-shipment-item';

export class SalesOrderItem extends Model<InferAttributes<SalesOrderItem>, InferCreationAttributes<SalesOrderItem>> {
  declare id: CreationOptional<string>;
  declare salesOrderId: string;
  declare productId: string;
  declare orderedQuantity: number;
  declare reservedQuantity: CreationOptional<number>;
  declare fulfilledQuantity: CreationOptional<number>;
  declare unitPrice: string;
  declare lineTotal: string;
  declare salesOrder?: NonAttribute<SalesOrder>;
  declare product?: NonAttribute<Product>;
  declare shipmentItems?: NonAttribute<SalesShipmentItem[]>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

SalesOrderItem.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  salesOrderId: { type: DataTypes.UUID, allowNull: false, field: 'sales_order_id' },
  productId: { type: DataTypes.UUID, allowNull: false, field: 'product_id' },
  orderedQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, field: 'ordered_quantity' },
  reservedQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0, field: 'reserved_quantity' },
  fulfilledQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0, field: 'fulfilled_quantity' },
  unitPrice: { type: DataTypes.DECIMAL(15, 2), allowNull: false, field: 'unit_price' },
  lineTotal: { type: DataTypes.DECIMAL(15, 2), allowNull: false, field: 'line_total' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize,
  tableName: 'sales_order_items',
  modelName: 'SalesOrderItem',
  indexes: [
    { name: 'sales_order_items_order_product_unique', unique: true, fields: ['sales_order_id', 'product_id'] },
    { name: 'sales_order_items_product_idx', fields: ['product_id'] },
  ],
});
