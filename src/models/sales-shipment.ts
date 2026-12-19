import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { SalesOrder } from './sales-order';
import type { SalesShipmentItem } from './sales-shipment-item';
import type { User } from './user';

export class SalesShipment extends Model<InferAttributes<SalesShipment>, InferCreationAttributes<SalesShipment>> {
  declare id: CreationOptional<string>;
  declare shipmentNumber: string;
  declare salesOrderId: string;
  declare shippedDate: Date;
  declare shippedBy: string;
  declare notes: CreationOptional<string | null>;
  declare idempotencyKey: string;
  declare requestHash: string;
  declare salesOrder?: NonAttribute<SalesOrder>;
  declare shipper?: NonAttribute<User>;
  declare items?: NonAttribute<SalesShipmentItem[]>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

SalesShipment.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  shipmentNumber: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: 'shipment_number' },
  salesOrderId: { type: DataTypes.UUID, allowNull: false, field: 'sales_order_id' },
  shippedDate: { type: DataTypes.DATE, allowNull: false, field: 'shipped_date' },
  shippedBy: { type: DataTypes.UUID, allowNull: false, field: 'shipped_by' },
  notes: { type: DataTypes.TEXT, allowNull: true },
  idempotencyKey: { type: DataTypes.STRING(128), allowNull: false, unique: true, field: 'idempotency_key' },
  requestHash: { type: DataTypes.STRING(64), allowNull: false, field: 'request_hash' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize,
  tableName: 'sales_shipments',
  modelName: 'SalesShipment',
  indexes: [{ name: 'sales_shipments_order_date_idx', fields: ['sales_order_id', 'shipped_date'] }],
});
