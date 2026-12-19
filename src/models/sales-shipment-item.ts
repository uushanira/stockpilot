import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { SalesOrderItem } from './sales-order-item';
import type { SalesShipment } from './sales-shipment';

export class SalesShipmentItem extends Model<InferAttributes<SalesShipmentItem>, InferCreationAttributes<SalesShipmentItem>> {
  declare id: CreationOptional<string>;
  declare salesShipmentId: string;
  declare salesOrderItemId: string;
  declare shippedQuantity: number;
  declare salesShipment?: NonAttribute<SalesShipment>;
  declare salesOrderItem?: NonAttribute<SalesOrderItem>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

SalesShipmentItem.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  salesShipmentId: { type: DataTypes.UUID, allowNull: false, field: 'sales_shipment_id' },
  salesOrderItemId: { type: DataTypes.UUID, allowNull: false, field: 'sales_order_item_id' },
  shippedQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, field: 'shipped_quantity' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize,
  tableName: 'sales_shipment_items',
  modelName: 'SalesShipmentItem',
  indexes: [{ name: 'sales_shipment_items_shipment_order_item_unique', unique: true, fields: ['sales_shipment_id', 'sales_order_item_id'] }],
});
