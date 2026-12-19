import { randomUUID } from 'node:crypto';
import {
  col,
  ForeignKeyConstraintError,
  fn,
  Includeable,
  Op,
  Transaction,
  UniqueConstraintError,
  where as sqlWhere,
  WhereOptions,
} from 'sequelize';
import { sequelize } from '../config/database';
import { Inventory, MovementType, Product, StockMovement, User, Warehouse } from '../models';
import {
  InventoryListQuery,
  StockAdjustmentInput,
  StockChangeInput,
  StockMovementListQuery,
  StockTransferInput,
} from '../validators/inventory';
import { recordAuditLog, recordOutboxEvent } from './outbox';

const MAX_QUANTITY = 2_147_483_647;
const inventoryIncludes: Includeable[] = [
  { model: Product, as: 'product', attributes: ['id', 'name', 'sku', 'isActive'] },
  { model: Warehouse, as: 'warehouse', attributes: ['id', 'name', 'code', 'isActive'] },
];

export class InventoryError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
    this.name = 'InventoryError';
  }
}

const publicInventory = (inventory: Inventory) => ({
  id: inventory.id,
  productId: inventory.productId,
  warehouseId: inventory.warehouseId,
  quantity: inventory.quantity,
  reservedQuantity: inventory.reservedQuantity,
  availableQuantity: inventory.quantity - inventory.reservedQuantity,
  reorderLevel: inventory.reorderLevel,
  isLowStock: inventory.quantity <= inventory.reorderLevel,
  product: inventory.product ? {
    id: inventory.product.id,
    name: inventory.product.name,
    sku: inventory.product.sku,
    isActive: inventory.product.isActive,
  } : undefined,
  warehouse: inventory.warehouse ? {
    id: inventory.warehouse.id,
    name: inventory.warehouse.name,
    code: inventory.warehouse.code,
    isActive: inventory.warehouse.isActive,
  } : undefined,
  createdAt: inventory.createdAt,
  updatedAt: inventory.updatedAt,
});

const publicMovement = (movement: StockMovement) => ({
  id: movement.id,
  inventoryId: movement.inventoryId,
  movementType: movement.movementType,
  quantityDelta: movement.quantityDelta,
  previousQuantity: movement.previousQuantity,
  newQuantity: movement.newQuantity,
  referenceNumber: movement.referenceNumber,
  transferId: movement.transferId,
  notes: movement.notes,
  performedBy: movement.performedBy,
  performedByUser: movement.performedByUser ? {
    id: movement.performedByUser.id,
    name: movement.performedByUser.name,
    email: movement.performedByUser.email,
  } : undefined,
  inventory: movement.inventory ? publicInventory(movement.inventory) : undefined,
  createdAt: movement.createdAt,
});

const assertQuantity = (quantity: number, allowZero = false): void => {
  if (!Number.isInteger(quantity) || quantity > MAX_QUANTITY || quantity < (allowZero ? 0 : 1)) {
    throw new InventoryError(400, allowZero
      ? `Quantity must be an integer between 0 and ${MAX_QUANTITY}`
      : `Quantity must be a positive integer no greater than ${MAX_QUANTITY}`);
  }
};

const ensureActiveProductAndWarehouse = async (
  productId: string,
  warehouseId: string,
  transaction: Transaction,
): Promise<void> => {
  const product = await Product.findByPk(productId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!product) throw new InventoryError(404, 'Product not found');
  if (!product.isActive) throw new InventoryError(409, 'Product is inactive');

  const warehouse = await Warehouse.findByPk(warehouseId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!warehouse) throw new InventoryError(404, 'Warehouse not found');
  if (!warehouse.isActive) throw new InventoryError(409, 'Warehouse is inactive');
};

export const createInventory = async (productId: string, warehouseId: string, reorderLevel: number, createdBy?: string) => {
  assertQuantity(reorderLevel, true);
  try {
    const created = await sequelize.transaction(async (transaction) => {
      await ensureActiveProductAndWarehouse(productId, warehouseId, transaction);
      const inventory = await Inventory.create({ productId, warehouseId, quantity: 0, reorderLevel }, { transaction });
      await recordAuditLog({ userId: createdBy, action: 'CREATE', entityType: 'inventory', entityId: inventory.id, newValues: { productId, warehouseId, quantity: 0, reorderLevel } }, transaction);
      await recordOutboxEvent('INVENTORY_CHANGED', 'inventory', inventory.id, { inventoryId: inventory.id }, transaction);
      return inventory;
    });
    const result = await Inventory.findByPk(created.id, { include: inventoryIncludes });
    if (!result) throw new InventoryError(500, 'Inventory record could not be loaded after creation');
    return publicInventory(result);
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new InventoryError(409, 'Inventory already exists for this product and warehouse');
    if (error instanceof ForeignKeyConstraintError) throw new InventoryError(404, 'Product or warehouse not found');
    throw error;
  }
};

export interface InventoryQueryOptions extends InventoryListQuery { forceLowStock?: boolean }

export const listInventory = async (query: InventoryQueryOptions) => {
  const filters: WhereOptions[] = [];
  if (query.productId) filters.push({ productId: query.productId });
  if (query.warehouseId) filters.push({ warehouseId: query.warehouseId });
  if (query.forceLowStock || query.lowStock === true) {
    filters.push(sqlWhere(col('Inventory.quantity'), Op.lte, col('Inventory.reorder_level')));
  } else if (query.lowStock === false) {
    filters.push(sqlWhere(col('Inventory.quantity'), Op.gt, col('Inventory.reorder_level')));
  }

  const includes = [...inventoryIncludes];
  if (query.search) {
    const escapedSearch = query.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
    includes[0] = {
      model: Product,
      as: 'product',
      attributes: ['id', 'name', 'sku', 'isActive'],
      required: true,
      where: { [Op.or]: [
        sqlWhere(fn('LOWER', col('product.name')), { [Op.like]: `%${escapedSearch}%` }),
        sqlWhere(fn('LOWER', col('product.sku')), { [Op.like]: `%${escapedSearch}%` }),
      ] },
    };
  }

  const result = await Inventory.findAndCountAll({
    where: filters.length > 0 ? { [Op.and]: filters } : {},
    include: includes,
    distinct: true,
    order: [['createdAt', 'DESC'], ['id', 'ASC']],
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });

  return {
    inventory: result.rows.map(publicInventory),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total: result.count,
      totalPages: Math.ceil(result.count / query.pageSize),
    },
  };
};

export const getInventory = async (id: string) => {
  const inventory = await Inventory.findByPk(id, { include: inventoryIncludes });
  if (!inventory) throw new InventoryError(404, 'Inventory record not found');
  return publicInventory(inventory);
};

export const updateReorderLevel = async (id: string, reorderLevel: number) => {
  assertQuantity(reorderLevel, true);
  await sequelize.transaction(async (transaction) => {
    const inventory = await Inventory.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!inventory) throw new InventoryError(404, 'Inventory record not found');
    const previousValues = { reorderLevel: inventory.reorderLevel };
    if (inventory.reorderLevel !== reorderLevel) {
      await inventory.update({ reorderLevel }, { transaction });
      await recordAuditLog({ action: 'UPDATE_REORDER_LEVEL', entityType: 'inventory', entityId: inventory.id, previousValues, newValues: { reorderLevel } }, transaction);
      await recordOutboxEvent('INVENTORY_CHANGED', 'inventory', inventory.id, { inventoryId: inventory.id }, transaction);
    }
  });
  return getInventory(id);
};

const getLockedInventory = async (inventoryId: string, transaction: Transaction): Promise<Inventory> => {
  const current = await Inventory.findByPk(inventoryId, { transaction });
  if (!current) throw new InventoryError(404, 'Inventory record not found');
  // Acquire entity locks before the balance lock. Transfers use the same order,
  // preventing a stock-in/out operation from deadlocking against a transfer.
  await ensureActiveProductAndWarehouse(current.productId, current.warehouseId, transaction);
  const locked = await Inventory.findByPk(inventoryId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!locked) throw new InventoryError(404, 'Inventory record not found');
  return locked;
};

const applyChange = async (
  inventory: Inventory,
  movementType: MovementType,
  newQuantity: number,
  performedBy: string,
  transaction: Transaction,
  metadata: { referenceNumber?: string; notes?: string | null; transferId?: string | null } = {},
  nextReservedQuantity = inventory.reservedQuantity,
): Promise<StockMovement> => {
  assertQuantity(newQuantity, true);
  if (nextReservedQuantity < 0 || nextReservedQuantity > newQuantity) {
    throw new InventoryError(409, 'Reserved quantity cannot exceed physical stock');
  }
  const previousQuantity = inventory.quantity;
  const previousReservedQuantity = inventory.reservedQuantity;
  const quantityDelta = newQuantity - previousQuantity;
  await inventory.update(
    { quantity: newQuantity, reservedQuantity: nextReservedQuantity },
    { transaction, fields: ['quantity', 'reservedQuantity'], stockMovementWrite: true, reservationWrite: true } as never,
  );
  const movement = await StockMovement.create({
    inventoryId: inventory.id,
    movementType,
    quantityDelta,
    previousQuantity,
    newQuantity,
    referenceNumber: metadata.referenceNumber ?? null,
    transferId: metadata.transferId ?? null,
    notes: metadata.notes ?? null,
    performedBy,
    createdAt: new Date(),
  }, { transaction });
  await recordAuditLog({ userId: performedBy, action: `STOCK_${movementType}`, entityType: 'inventory', entityId: inventory.id, previousValues: { quantity: previousQuantity, reservedQuantity: previousReservedQuantity }, newValues: { quantity: newQuantity, reservedQuantity: nextReservedQuantity, quantityDelta, movementId: movement.id } }, transaction);
  await recordOutboxEvent('INVENTORY_CHANGED', 'inventory', inventory.id, { inventoryId: inventory.id, movementId: movement.id }, transaction);
  return movement;
};

export const stockInWithinTransaction = async (
  input: StockChangeInput,
  performedBy: string,
  transaction: Transaction,
) => changeStockWithinTransaction(input, performedBy, MovementType.StockIn, transaction);

const changeStockWithinTransaction = async (
  input: StockChangeInput,
  performedBy: string,
  movementType: MovementType.StockIn | MovementType.StockOut,
  transaction: Transaction,
) => {
  assertQuantity(input.quantity);
  const inventory = await getLockedInventory(input.inventoryId, transaction);
  const newQuantity = movementType === MovementType.StockIn
    ? inventory.quantity + input.quantity
    : inventory.quantity - input.quantity;
  if (newQuantity < 0) throw new InventoryError(409, 'Insufficient stock for this operation');
  if (newQuantity < inventory.reservedQuantity) throw new InventoryError(409, 'Stock is reserved and unavailable for this operation');
  if (newQuantity > MAX_QUANTITY) throw new InventoryError(409, 'Inventory quantity exceeds the supported maximum');
  const movement = await applyChange(inventory, movementType, newQuantity, performedBy, transaction, input);
  return {
    inventory: publicInventory(await getInventoryWithinTransaction(inventory.id, transaction)),
    movement: publicMovement(movement),
  };
};

const getInventoryWithinTransaction = async (id: string, transaction: Transaction): Promise<Inventory> => {
  const inventory = await Inventory.findByPk(id, { transaction, include: inventoryIncludes });
  if (!inventory) throw new InventoryError(404, 'Inventory record not found');
  return inventory;
};

export const stockIn = (input: StockChangeInput, performedBy: string) => sequelize.transaction(
  (transaction) => stockInWithinTransaction(input, performedBy, transaction),
);
export const stockOut = (input: StockChangeInput, performedBy: string) => sequelize.transaction(
  (transaction) => changeStockWithinTransaction(input, performedBy, MovementType.StockOut, transaction),
);

export const adjustStock = async (input: StockAdjustmentInput, performedBy: string) => {
  assertQuantity(input.newQuantity, true);
  return sequelize.transaction(async (transaction) => {
    const inventory = await getLockedInventory(input.inventoryId, transaction);
    if (input.newQuantity < inventory.reservedQuantity) throw new InventoryError(409, 'Adjustment cannot reduce stock below the reserved quantity');
    const movement = await applyChange(inventory, MovementType.Adjustment, input.newQuantity, performedBy, transaction, {
      referenceNumber: input.referenceNumber,
      notes: input.reason,
    });
    return { inventory: publicInventory(await getInventoryWithinTransaction(inventory.id, transaction)), movement: publicMovement(movement) };
  });
};

const createOrGetDestinationInventory = async (
  productId: string,
  warehouseId: string,
  transaction: Transaction,
): Promise<Inventory> => {
  const [inventory] = await Inventory.findOrCreate({
    where: { productId, warehouseId },
    defaults: { productId, warehouseId, quantity: 0, reorderLevel: 0 },
    transaction,
  });
  return inventory;
};

export const ensureInventoryForStockInWithinTransaction = async (
  productId: string,
  warehouseId: string,
  transaction: Transaction,
): Promise<Inventory> => {
  await ensureActiveProductAndWarehouse(productId, warehouseId, transaction);
  return createOrGetDestinationInventory(productId, warehouseId, transaction);
};

export const transferStock = async (input: StockTransferInput, performedBy: string) => {
  assertQuantity(input.quantity);
  if (input.sourceWarehouseId === input.destinationWarehouseId) {
    throw new InventoryError(400, 'Source and destination warehouses must be different');
  }

  return sequelize.transaction(async (transaction) => {
    const product = await Product.findByPk(input.productId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!product) throw new InventoryError(404, 'Product not found');
    if (!product.isActive) throw new InventoryError(409, 'Product is inactive');

    const warehousesById = new Map<string, Warehouse>();
    for (const id of [input.sourceWarehouseId, input.destinationWarehouseId].sort()) {
      const warehouse = await Warehouse.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (warehouse) warehousesById.set(id, warehouse);
    }
    const sourceWarehouse = warehousesById.get(input.sourceWarehouseId);
    const destinationWarehouse = warehousesById.get(input.destinationWarehouseId);
    if (!sourceWarehouse) throw new InventoryError(404, 'Source warehouse not found');
    if (!destinationWarehouse) throw new InventoryError(404, 'Destination warehouse not found');
    if (!sourceWarehouse.isActive || !destinationWarehouse.isActive) throw new InventoryError(409, 'Both warehouses must be active');

    const source = await Inventory.findOne({ where: { productId: input.productId, warehouseId: input.sourceWarehouseId }, transaction });
    if (!source) throw new InventoryError(404, 'Source inventory record not found');
    const destination = await createOrGetDestinationInventory(input.productId, input.destinationWarehouseId, transaction);

    const lockedById = new Map<string, Inventory>();
    for (const record of [source, destination].sort((a, b) => a.id.localeCompare(b.id))) {
      const locked = await Inventory.findByPk(record.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!locked) throw new InventoryError(404, 'Inventory record not found');
      lockedById.set(locked.id, locked);
    }
    const lockedSource = lockedById.get(source.id)!;
    const lockedDestination = lockedById.get(destination.id)!;
    if (lockedSource.quantity - lockedSource.reservedQuantity < input.quantity) throw new InventoryError(409, 'Insufficient available stock for this transfer');
    if (lockedDestination.quantity + input.quantity > MAX_QUANTITY) throw new InventoryError(409, 'Destination quantity exceeds the supported maximum');

    const transferId = randomUUID();
    const metadata = { referenceNumber: input.referenceNumber, notes: input.notes, transferId };
    const outgoing = await applyChange(lockedSource, MovementType.TransferOut, lockedSource.quantity - input.quantity, performedBy, transaction, metadata);
    const incoming = await applyChange(lockedDestination, MovementType.TransferIn, lockedDestination.quantity + input.quantity, performedBy, transaction, metadata);
    return {
      transferId,
      source: publicInventory(await getInventoryWithinTransaction(lockedSource.id, transaction)),
      destination: publicInventory(await getInventoryWithinTransaction(lockedDestination.id, transaction)),
      movements: [publicMovement(outgoing), publicMovement(incoming)],
    };
  });
};

export const lockInventoryForReservationWithinTransaction = async (
  productId: string,
  warehouseId: string,
  transaction: Transaction,
): Promise<Inventory> => {
  const inventory = await Inventory.findOne({
    where: { productId, warehouseId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!inventory) throw new InventoryError(409, `No inventory record exists for product ${productId} in warehouse ${warehouseId}`);
  return inventory;
};

export const reserveLockedInventoryWithinTransaction = async (
  inventory: Inventory,
  quantity: number,
  transaction: Transaction,
): Promise<void> => {
  assertQuantity(quantity);
  const available = inventory.quantity - inventory.reservedQuantity;
  if (available < quantity) throw new InventoryError(409, 'Insufficient available stock to confirm the sales order');
  await inventory.update({ reservedQuantity: inventory.reservedQuantity + quantity }, {
    transaction,
    fields: ['reservedQuantity'],
    reservationWrite: true,
  } as never);
  await recordOutboxEvent('INVENTORY_CHANGED', 'inventory', inventory.id, { inventoryId: inventory.id }, transaction);
};

export const releaseLockedInventoryReservationWithinTransaction = async (
  inventory: Inventory,
  quantity: number,
  transaction: Transaction,
): Promise<void> => {
  assertQuantity(quantity);
  if (inventory.reservedQuantity < quantity) throw new InventoryError(409, 'Inventory reservation is inconsistent');
  await inventory.update({ reservedQuantity: inventory.reservedQuantity - quantity }, {
    transaction,
    fields: ['reservedQuantity'],
    reservationWrite: true,
  } as never);
  await recordOutboxEvent('INVENTORY_CHANGED', 'inventory', inventory.id, { inventoryId: inventory.id }, transaction);
};

export const stockOutReservedWithinTransaction = async (
  input: StockChangeInput,
  performedBy: string,
  transaction: Transaction,
) => {
  assertQuantity(input.quantity);
  const inventory = await getLockedInventory(input.inventoryId, transaction);
  if (inventory.reservedQuantity < input.quantity) throw new InventoryError(409, 'Shipment quantity exceeds reserved stock');
  const newQuantity = inventory.quantity - input.quantity;
  if (newQuantity < 0) throw new InventoryError(409, 'Insufficient physical stock');
  const newReservedQuantity = inventory.reservedQuantity - input.quantity;
  const movement = await applyChange(
    inventory,
    MovementType.StockOut,
    newQuantity,
    performedBy,
    transaction,
    input,
    newReservedQuantity,
  );
  return {
    inventory: publicInventory(await getInventoryWithinTransaction(inventory.id, transaction)),
    movement: publicMovement(movement),
  };
};

export const listStockMovements = async (query: StockMovementListQuery) => {
  const inventoryWhere: WhereOptions = {};
  if (query.inventoryId) Object.assign(inventoryWhere, { id: query.inventoryId });
  if (query.productId) Object.assign(inventoryWhere, { productId: query.productId });
  if (query.warehouseId) Object.assign(inventoryWhere, { warehouseId: query.warehouseId });

  const result = await StockMovement.findAndCountAll({
    where: {
      ...(query.movementType ? { movementType: query.movementType } : {}),
      ...(query.performedBy ? { performedBy: query.performedBy } : {}),
    },
    include: [{
      model: Inventory,
      as: 'inventory',
      where: Object.keys(inventoryWhere).length > 0 ? inventoryWhere : undefined,
      required: Object.keys(inventoryWhere).length > 0,
      include: inventoryIncludes,
    }, {
      model: User,
      as: 'performedByUser',
      attributes: ['id', 'name', 'email'],
    }],
    distinct: true,
    order: [['createdAt', 'DESC'], ['id', 'ASC']],
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });
  return {
    movements: result.rows.map(publicMovement),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total: result.count,
      totalPages: Math.ceil(result.count / query.pageSize),
    },
  };
};

export const getStockMovement = async (id: string) => {
  const movement = await StockMovement.findByPk(id, {
    include: [{ model: Inventory, as: 'inventory', include: inventoryIncludes }, {
      model: User,
      as: 'performedByUser',
      attributes: ['id', 'name', 'email'],
    }],
  });
  if (!movement) throw new InventoryError(404, 'Stock movement not found');
  return publicMovement(movement);
};
