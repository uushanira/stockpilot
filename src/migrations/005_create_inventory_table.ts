import { DataTypes, QueryInterface } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.createTable('inventory', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    product_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'products', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'RESTRICT',
    },
    warehouse_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'warehouses', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'RESTRICT',
    },
    quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    reorder_level: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    created_at: { type: DataTypes.DATE, allowNull: false },
    updated_at: { type: DataTypes.DATE, allowNull: false },
  });

  await queryInterface.addConstraint('inventory', {
    fields: ['product_id', 'warehouse_id'],
    type: 'unique',
    name: 'inventory_product_warehouse_unique',
  });
  await queryInterface.addIndex('inventory', ['product_id'], { name: 'inventory_product_id_idx' });
  await queryInterface.addIndex('inventory', ['warehouse_id'], { name: 'inventory_warehouse_id_idx' });
  await queryInterface.addIndex('inventory', ['quantity', 'reorder_level'], { name: 'inventory_low_stock_idx' });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.dropTable('inventory');
};
