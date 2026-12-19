import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { Customer } from './customer';
import type { SalesOrderItem } from './sales-order-item';
import type { SalesShipment } from './sales-shipment';
import type { User } from './user';
import type { Warehouse } from './warehouse';

export enum SalesOrderStatus {
  Draft = 'DRAFT',
  Confirmed = 'CONFIRMED',
  PartiallyFulfilled = 'PARTIALLY_FULFILLED',
  Fulfilled = 'FULFILLED',
  Cancelled = 'CANCELLED',
}

export class SalesOrder extends Model<InferAttributes<SalesOrder>, InferCreationAttributes<SalesOrder>> {
  declare id: CreationOptional<string>;
  declare orderNumber: string;
  declare customerId: string;
  declare warehouseId: string;
  declare orderDate: Date;
  declare expectedDeliveryDate: CreationOptional<Date | null>;
  declare status: CreationOptional<SalesOrderStatus>;
  declare subtotal: string;
  declare totalAmount: string;
  declare notes: CreationOptional<string | null>;
  declare createdBy: string;
  declare confirmedBy: CreationOptional<string | null>;
  declare confirmedAt: CreationOptional<Date | null>;
  declare customer?: NonAttribute<Customer>;
  declare warehouse?: NonAttribute<Warehouse>;
  declare items?: NonAttribute<SalesOrderItem[]>;
  declare shipments?: NonAttribute<SalesShipment[]>;
  declare creator?: NonAttribute<User>;
  declare confirmer?: NonAttribute<User>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

SalesOrder.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  orderNumber: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: 'order_number' },
  customerId: { type: DataTypes.UUID, allowNull: false, field: 'customer_id' },
  warehouseId: { type: DataTypes.UUID, allowNull: false, field: 'warehouse_id' },
  orderDate: { type: DataTypes.DATE, allowNull: false, field: 'order_date' },
  expectedDeliveryDate: { type: DataTypes.DATE, allowNull: true, field: 'expected_delivery_date' },
  status: { type: DataTypes.ENUM(...Object.values(SalesOrderStatus)), allowNull: false, defaultValue: SalesOrderStatus.Draft },
  subtotal: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  totalAmount: { type: DataTypes.DECIMAL(15, 2), allowNull: false, field: 'total_amount' },
  notes: { type: DataTypes.TEXT, allowNull: true },
  createdBy: { type: DataTypes.UUID, allowNull: false, field: 'created_by' },
  confirmedBy: { type: DataTypes.UUID, allowNull: true, field: 'confirmed_by' },
  confirmedAt: { type: DataTypes.DATE, allowNull: true, field: 'confirmed_at' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize,
  tableName: 'sales_orders',
  modelName: 'SalesOrder',
  indexes: [
    { name: 'sales_orders_customer_date_idx', fields: ['customer_id', 'order_date'] },
    { name: 'sales_orders_warehouse_date_idx', fields: ['warehouse_id', 'order_date'] },
    { name: 'sales_orders_status_date_idx', fields: ['status', 'order_date'] },
  ],
});
