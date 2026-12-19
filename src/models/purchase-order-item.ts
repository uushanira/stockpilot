import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { GoodsReceiptItem } from './goods-receipt-item';
import type { Product } from './product';
import type { PurchaseOrder } from './purchase-order';

export class PurchaseOrderItem extends Model<InferAttributes<PurchaseOrderItem>, InferCreationAttributes<PurchaseOrderItem>> {
  declare id: CreationOptional<string>;
  declare purchaseOrderId: string;
  declare productId: string;
  declare orderedQuantity: number;
  declare receivedQuantity: CreationOptional<number>;
  declare unitPrice: string;
  declare lineTotal: string;
  declare purchaseOrder?: NonAttribute<PurchaseOrder>;
  declare product?: NonAttribute<Product>;
  declare goodsReceiptItems?: NonAttribute<GoodsReceiptItem[]>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

PurchaseOrderItem.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  purchaseOrderId: { type: DataTypes.UUID, allowNull: false, field: 'purchase_order_id' },
  productId: { type: DataTypes.UUID, allowNull: false, field: 'product_id' },
  orderedQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, field: 'ordered_quantity' },
  receivedQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0, field: 'received_quantity' },
  unitPrice: { type: DataTypes.DECIMAL(15, 2), allowNull: false, field: 'unit_price' },
  lineTotal: { type: DataTypes.DECIMAL(15, 2), allowNull: false, field: 'line_total' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize,
  tableName: 'purchase_order_items',
  modelName: 'PurchaseOrderItem',
  indexes: [
    { name: 'purchase_order_items_order_product_unique', unique: true, fields: ['purchase_order_id', 'product_id'] },
    { name: 'purchase_order_items_product_idx', fields: ['product_id'] },
  ],
});
