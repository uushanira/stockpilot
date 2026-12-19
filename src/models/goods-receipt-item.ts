import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { GoodsReceipt } from './goods-receipt';
import type { PurchaseOrderItem } from './purchase-order-item';

export class GoodsReceiptItem extends Model<InferAttributes<GoodsReceiptItem>, InferCreationAttributes<GoodsReceiptItem>> {
  declare id: CreationOptional<string>;
  declare goodsReceiptId: string;
  declare purchaseOrderItemId: string;
  declare receivedQuantity: number;
  declare goodsReceipt?: NonAttribute<GoodsReceipt>;
  declare purchaseOrderItem?: NonAttribute<PurchaseOrderItem>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

GoodsReceiptItem.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  goodsReceiptId: { type: DataTypes.UUID, allowNull: false, field: 'goods_receipt_id' },
  purchaseOrderItemId: { type: DataTypes.UUID, allowNull: false, field: 'purchase_order_item_id' },
  receivedQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, field: 'received_quantity' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize,
  tableName: 'goods_receipt_items',
  modelName: 'GoodsReceiptItem',
  indexes: [{ name: 'goods_receipt_items_receipt_order_item_unique', unique: true, fields: ['goods_receipt_id', 'purchase_order_item_id'] }],
});
