import { DataTypes, QueryInterface, literal } from 'sequelize';

export const up = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.addColumn('inventory', 'reserved_quantity', {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: false,
    defaultValue: 0,
  });
  await queryInterface.addConstraint('inventory', {
    fields: ['reserved_quantity', 'quantity'],
    type: 'check',
    where: literal('reserved_quantity <= quantity'),
    name: 'inventory_reserved_not_above_physical_check',
  });
};

export const down = async (queryInterface: QueryInterface): Promise<void> => {
  await queryInterface.removeConstraint('inventory', 'inventory_reserved_not_above_physical_check');
  await queryInterface.removeColumn('inventory', 'reserved_quantity');
};
