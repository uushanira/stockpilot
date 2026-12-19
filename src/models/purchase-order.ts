import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { GoodsReceipt } from './goods-receipt';
import type { PurchaseOrderItem } from './purchase-order-item';
import type { Supplier } from './supplier';
import type { User } from './user';
import type { Warehouse } from './warehouse';

export enum PurchaseOrderStatus {
  Draft = 'DRAFT',
  Approved = 'APPROVED',
  PartiallyReceived = 'PARTIALLY_RECEIVED',
  Received = 'RECEIVED',
  Cancelled = 'CANCELLED',
}

export class PurchaseOrder extends Model<InferAttributes<PurchaseOrder>, InferCreationAttributes<PurchaseOrder>> {
  declare id: CreationOptional<string>;
  declare orderNumber: string;
  declare supplierId: string;
  declare warehouseId: string;
  declare orderDate: Date;
  declare expectedDeliveryDate: CreationOptional<Date | null>;
  declare status: CreationOptional<PurchaseOrderStatus>;
  declare subtotal: string;
  declare totalAmount: string;
  declare notes: CreationOptional<string | null>;
  declare createdBy: string;
  declare approvedBy: CreationOptional<string | null>;
  declare approvedAt: CreationOptional<Date | null>;
  declare supplier?: NonAttribute<Supplier>;
  declare warehouse?: NonAttribute<Warehouse>;
  declare items?: NonAttribute<PurchaseOrderItem[]>;
  declare receipts?: NonAttribute<GoodsReceipt[]>;
  declare creator?: NonAttribute<User>;
  declare approver?: NonAttribute<User>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

PurchaseOrder.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  orderNumber: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: 'order_number' },
  supplierId: { type: DataTypes.UUID, allowNull: false, field: 'supplier_id' },
  warehouseId: { type: DataTypes.UUID, allowNull: false, field: 'warehouse_id' },
  orderDate: { type: DataTypes.DATE, allowNull: false, field: 'order_date' },
  expectedDeliveryDate: { type: DataTypes.DATE, allowNull: true, field: 'expected_delivery_date' },
  status: { type: DataTypes.ENUM(...Object.values(PurchaseOrderStatus)), allowNull: false, defaultValue: PurchaseOrderStatus.Draft },
  subtotal: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  totalAmount: { type: DataTypes.DECIMAL(15, 2), allowNull: false, field: 'total_amount' },
  notes: { type: DataTypes.TEXT, allowNull: true },
  createdBy: { type: DataTypes.UUID, allowNull: false, field: 'created_by' },
  approvedBy: { type: DataTypes.UUID, allowNull: true, field: 'approved_by' },
  approvedAt: { type: DataTypes.DATE, allowNull: true, field: 'approved_at' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize,
  tableName: 'purchase_orders',
  modelName: 'PurchaseOrder',
  indexes: [
    { name: 'purchase_orders_supplier_date_idx', fields: ['supplier_id', 'order_date'] },
    { name: 'purchase_orders_warehouse_date_idx', fields: ['warehouse_id', 'order_date'] },
    { name: 'purchase_orders_status_date_idx', fields: ['status', 'order_date'] },
  ],
});
