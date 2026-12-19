import { col, fn, Op, UniqueConstraintError, where as sqlWhere, WhereOptions } from 'sequelize';
import { Warehouse } from '../models/warehouse';
import { sequelize } from '../config/database';
import { recordAuditLog, recordOutboxEvent } from './outbox';

export class WarehouseError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
    this.name = 'WarehouseError';
  }
}

export interface WarehouseListQuery {
  search?: string;
  page: number;
  pageSize: number;
  isActive?: boolean;
}

export interface WarehouseInput {
  name?: string;
  code?: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
  description?: string | null;
  isActive?: boolean;
}

export interface CreateWarehouseInput extends WarehouseInput {
  name: string;
  code: string;
}

const toPublicWarehouse = (warehouse: Warehouse) => ({
  id: warehouse.id,
  name: warehouse.name,
  code: warehouse.code,
  address: warehouse.address,
  city: warehouse.city,
  state: warehouse.state,
  country: warehouse.country,
  postalCode: warehouse.postalCode,
  description: warehouse.description,
  isActive: warehouse.isActive,
  createdAt: warehouse.createdAt,
  updatedAt: warehouse.updatedAt,
});

export const listWarehouses = async (query: WarehouseListQuery) => {
  const filters: WhereOptions[] = [];
  if (query.isActive !== undefined) filters.push({ isActive: query.isActive });
  if (query.search) {
    const escapedSearch = query.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
    filters.push({ [Op.or]: [
      sqlWhere(fn('LOWER', col('name')), { [Op.like]: `%${escapedSearch}%` }),
      sqlWhere(fn('LOWER', col('code')), { [Op.like]: `%${escapedSearch}%` }),
    ] });
  }
  const where: WhereOptions = filters.length > 0 ? { [Op.and]: filters } : {};
  const result = await Warehouse.findAndCountAll({
    where,
    order: [['name', 'ASC'], ['id', 'ASC']],
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });
  return {
    warehouses: result.rows.map(toPublicWarehouse),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total: result.count,
      totalPages: Math.ceil(result.count / query.pageSize),
    },
  };
};

export const getWarehouse = async (id: string) => {
  const warehouse = await Warehouse.findByPk(id);
  if (!warehouse) throw new WarehouseError(404, 'Warehouse not found');
  return toPublicWarehouse(warehouse);
};

export const createWarehouse = async (input: CreateWarehouseInput) => {
  try {
    const warehouse = await sequelize.transaction(async (transaction) => {
      const created = await Warehouse.create(input, { transaction });
      await recordAuditLog({ action: 'CREATE', entityType: 'warehouse', entityId: created.id, newValues: { ...input } }, transaction);
      await recordOutboxEvent('WAREHOUSE_CHANGED', 'warehouse', created.id, { warehouseId: created.id }, transaction);
      return created;
    });
    return toPublicWarehouse(warehouse);
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new WarehouseError(409, 'A warehouse with this code already exists');
    throw error;
  }
};

export const updateWarehouse = async (id: string, input: WarehouseInput) => {
  try {
    const warehouse = await sequelize.transaction(async (transaction) => {
      const existing = await Warehouse.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!existing) throw new WarehouseError(404, 'Warehouse not found');
      const previousValues = Object.fromEntries(Object.keys(input).map((key) => [key, existing.get(key)]));
      await existing.update(input, { transaction });
      await recordAuditLog({ action: input.isActive === false ? 'DEACTIVATE' : 'UPDATE', entityType: 'warehouse', entityId: id, previousValues, newValues: { ...input } }, transaction);
      await recordOutboxEvent('WAREHOUSE_CHANGED', 'warehouse', id, { warehouseId: id }, transaction);
      return existing;
    });
    return toPublicWarehouse(warehouse);
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new WarehouseError(409, 'A warehouse with this code already exists');
    throw error;
  }
};

export const deleteWarehouse = async (id: string): Promise<void> => {
  await sequelize.transaction(async (transaction) => {
    const warehouse = await Warehouse.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!warehouse) throw new WarehouseError(404, 'Warehouse not found');
    const previousValues = { name: warehouse.name, code: warehouse.code, isActive: warehouse.isActive };
    await warehouse.destroy({ transaction });
    await recordAuditLog({ action: 'DELETE', entityType: 'warehouse', entityId: id, previousValues }, transaction);
    await recordOutboxEvent('WAREHOUSE_CHANGED', 'warehouse', id, { warehouseId: id, deleted: true }, transaction);
  });
};
