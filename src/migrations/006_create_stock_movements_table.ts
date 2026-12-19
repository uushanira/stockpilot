import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('stock_movements', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    inventory_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'inventory', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'RESTRICT',
    },
    movement_type: {
      type: DataTypes.ENUM('STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'TRANSFER_IN', 'TRANSFER_OUT'),
      allowNull: false,
    },
    quantity_delta: { type: DataTypes.INTEGER, allowNull: false },
    previous_quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    new_quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    reference_number: { type: DataTypes.STRING(100), allowNull: true },
    transfer_id: { type: DataTypes.UUID, allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
    performed_by: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'RESTRICT',
    },
    created_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.addIndex('stock_movements', ['inventory_id', 'created_at'], { name: 'stock_movements_inventory_created_idx' });
  await queryInterface.addIndex('stock_movements', ['movement_type'], { name: 'stock_movements_type_idx' });
  await queryInterface.addIndex('stock_movements', ['transfer_id'], { name: 'stock_movements_transfer_id_idx' });
  await queryInterface.addIndex('stock_movements', ['performed_by'], { name: 'stock_movements_performed_by_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.dropTable('stock_movements');
};
