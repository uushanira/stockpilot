import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { Inventory } from './inventory';
import type { User } from './user';

export enum MovementType {
  StockIn = 'STOCK_IN',
  StockOut = 'STOCK_OUT',
  Adjustment = 'ADJUSTMENT',
  TransferIn = 'TRANSFER_IN',
  TransferOut = 'TRANSFER_OUT',
}

export class StockMovement extends Model<InferAttributes<StockMovement>, InferCreationAttributes<StockMovement>> {
  declare id: CreationOptional<string>;
  declare inventoryId: string;
  declare movementType: MovementType;
  declare quantityDelta: number;
  declare previousQuantity: number;
  declare newQuantity: number;
  declare referenceNumber: CreationOptional<string | null>;
  declare transferId: CreationOptional<string | null>;
  declare notes: CreationOptional<string | null>;
  declare performedBy: string;
  declare inventory?: NonAttribute<Inventory>;
  declare performedByUser?: NonAttribute<User>;
  declare createdAt: CreationOptional<Date>;
}

StockMovement.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    inventoryId: { type: DataTypes.UUID, allowNull: false, field: 'inventory_id' },
    movementType: { type: DataTypes.ENUM(...Object.values(MovementType)), allowNull: false, field: 'movement_type' },
    quantityDelta: { type: DataTypes.INTEGER, allowNull: false, field: 'quantity_delta' },
    previousQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, field: 'previous_quantity' },
    newQuantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, field: 'new_quantity' },
    referenceNumber: { type: DataTypes.STRING(100), allowNull: true, field: 'reference_number' },
    transferId: { type: DataTypes.UUID, allowNull: true, field: 'transfer_id' },
    notes: { type: DataTypes.TEXT, allowNull: true },
    performedBy: { type: DataTypes.UUID, allowNull: false, field: 'performed_by' },
    createdAt: { type: DataTypes.DATE, allowNull: false },
  },
  { sequelize, tableName: 'stock_movements', modelName: 'StockMovement', timestamps: false },
);
