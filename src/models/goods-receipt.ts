import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { GoodsReceiptItem } from './goods-receipt-item';
import type { PurchaseOrder } from './purchase-order';
import type { User } from './user';

export class GoodsReceipt extends Model<InferAttributes<GoodsReceipt>, InferCreationAttributes<GoodsReceipt>> {
  declare id: CreationOptional<string>;
  declare receiptNumber: string;
  declare purchaseOrderId: string;
  declare receivedDate: Date;
  declare receivedBy: string;
  declare notes: CreationOptional<string | null>;
  declare idempotencyKey: string;
  declare requestHash: string;
  declare purchaseOrder?: NonAttribute<PurchaseOrder>;
  declare receiver?: NonAttribute<User>;
  declare items?: NonAttribute<GoodsReceiptItem[]>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

GoodsReceipt.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  receiptNumber: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: 'receipt_number' },
  purchaseOrderId: { type: DataTypes.UUID, allowNull: false, field: 'purchase_order_id' },
  receivedDate: { type: DataTypes.DATE, allowNull: false, field: 'received_date' },
  receivedBy: { type: DataTypes.UUID, allowNull: false, field: 'received_by' },
  notes: { type: DataTypes.TEXT, allowNull: true },
  idempotencyKey: { type: DataTypes.STRING(128), allowNull: false, unique: true, field: 'idempotency_key' },
  requestHash: { type: DataTypes.STRING(64), allowNull: false, field: 'request_hash' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize,
  tableName: 'goods_receipts',
  modelName: 'GoodsReceipt',
  indexes: [{ name: 'goods_receipts_order_date_idx', fields: ['purchase_order_id', 'received_date'] }],
});
