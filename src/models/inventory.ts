import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { Product } from './product';
import type { Warehouse } from './warehouse';

interface InventoryWriteOptions { stockMovementWrite?: boolean; reservationWrite?: boolean }

export class Inventory extends Model<InferAttributes<Inventory>, InferCreationAttributes<Inventory>> {
  declare id: CreationOptional<string>;
  declare productId: string;
  declare warehouseId: string;
  declare quantity: CreationOptional<number>;
  declare reservedQuantity: CreationOptional<number>;
  declare reorderLevel: CreationOptional<number>;
  declare product?: NonAttribute<Product>;
  declare warehouse?: NonAttribute<Warehouse>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Inventory.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    productId: { type: DataTypes.UUID, allowNull: false, field: 'product_id' },
    warehouseId: { type: DataTypes.UUID, allowNull: false, field: 'warehouse_id' },
    quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    reservedQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0, field: 'reserved_quantity' },
    reorderLevel: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0, field: 'reorder_level' },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    tableName: 'inventory',
    modelName: 'Inventory',
    indexes: [{ name: 'inventory_product_warehouse_unique', unique: true, fields: ['product_id', 'warehouse_id'] }],
    hooks: {
      beforeCreate(inventory) {
        if (inventory.quantity !== 0) throw new Error('Inventory must be initialized with zero quantity');
        if ((inventory.reservedQuantity ?? 0) !== 0) throw new Error('Inventory reservations must be initialized at zero');
      },
      beforeUpdate(inventory, options) {
        const writeOptions = options as typeof options & InventoryWriteOptions;
        if (inventory.changed('quantity') && !writeOptions.stockMovementWrite) {
          throw new Error('Inventory quantity can only be changed through a stock movement');
        }
        if (inventory.changed('reservedQuantity') && !writeOptions.reservationWrite) {
          throw new Error('Inventory reservations can only be changed through reservation operations');
        }
        if (inventory.reservedQuantity < 0 || inventory.quantity < inventory.reservedQuantity) {
          throw new Error('Reserved quantity cannot exceed physical inventory');
        }
      },
      beforeBulkUpdate(options) {
        const bulkOptions = options as typeof options & { attributes?: Record<string, unknown> } & InventoryWriteOptions;
        if (bulkOptions.attributes?.quantity !== undefined && !bulkOptions.stockMovementWrite) {
          throw new Error('Inventory quantity can only be changed through a stock movement');
        }
        if (bulkOptions.attributes?.reservedQuantity !== undefined && !bulkOptions.reservationWrite) {
          throw new Error('Inventory reservations can only be changed through reservation operations');
        }
      },
    },
  },
);
