import { Op } from 'sequelize';
import { sequelize } from '../src/config/database';
import { AuditLog, Inventory, OutboxEvent, Product, StockMovement, User, Warehouse } from '../src/models';
import { MovementType } from '../src/models/stock-movement';
import { listInventory, stockIn } from '../src/services/inventory';

const userId = 'c0000000-0000-4000-8000-000000000001';
const inventoryId = 'c0000000-0000-4000-8000-000000000002';
const productId = 'c0000000-0000-4000-8000-000000000003';
const warehouseId = 'c0000000-0000-4000-8000-000000000004';
const tx = { LOCK: { UPDATE: 'UPDATE' } } as never;

const inventory = () => Inventory.build({
  id: inventoryId, productId, warehouseId, quantity: 3, reorderLevel: 5,
  createdAt: new Date(), updatedAt: new Date(),
});

describe('Inventory service', () => {
  afterEach(() => jest.restoreAllMocks());

  it('constructs symbol-keyed low-stock and product-search filters with pagination', async () => {
    const find = jest.spyOn(Inventory, 'findAndCountAll').mockResolvedValue({ count: 0, rows: [] } as never);
    await listInventory({ productId, warehouseId, search: 'bolt', lowStock: true, page: 3, pageSize: 15 });
    const options = find.mock.calls[0][0] as {
      where: { [Op.and]: Array<{ productId?: string; warehouseId?: string; attribute?: { col?: string }; comparator?: symbol; logic?: { col?: string } }> };
      include: Array<{ where?: { [Op.or]: Array<{ logic: { [Op.like]: string } }> } }>;
      limit: number;
      offset: number;
    };
    const clauses = options.where[Op.and];
    expect(clauses).toContainEqual({ productId });
    expect(clauses).toContainEqual({ warehouseId });
    expect(clauses.some((clause) => clause.attribute?.col === 'Inventory.quantity' && clause.comparator === Op.lte && clause.logic?.col === 'Inventory.reorder_level')).toBe(true);
    expect(options.include[0].where?.[Op.or].map((condition) => condition.logic[Op.like])).toEqual(['%bolt%', '%bolt%']);
    expect(options).toMatchObject({ limit: 15, offset: 30 });
  });

  it.each([
    ['above-threshold', { lowStock: false }, Op.gt],
    ['forced low-stock', { forceLowStock: true }, Op.lte],
  ])('qualifies inventory columns for %s filtering', async (_label, query, comparator) => {
    const find = jest.spyOn(Inventory, 'findAndCountAll').mockResolvedValue({ count: 0, rows: [] } as never);
    await listInventory({ ...query, page: 1, pageSize: 10 });
    const options = find.mock.calls[0][0] as {
      where: { [Op.and]: Array<{ attribute?: { col?: string }; comparator?: symbol; logic?: { col?: string } }> };
    };
    expect(options.where[Op.and]).toContainEqual(expect.objectContaining({
      attribute: { col: 'Inventory.quantity' },
      comparator,
      logic: { col: 'Inventory.reorder_level' },
    }));
  });

  it('locks the balance and writes the stock change and movement in one transaction', async () => {
    jest.spyOn(sequelize, 'transaction').mockImplementation(((callback: (transaction: unknown) => Promise<unknown>) => callback(tx)) as never);
    jest.spyOn(AuditLog, 'create').mockImplementation(async (values) => AuditLog.build(values as never));
    jest.spyOn(OutboxEvent, 'create').mockImplementation(async (values) => OutboxEvent.build(values as never));
    const record = inventory();
    jest.spyOn(Inventory, 'findByPk').mockResolvedValue(record);
    jest.spyOn(Product, 'findByPk').mockResolvedValue(Product.build({
      id: productId, name: 'Bolt', sku: 'BOLT', categoryId: 'c0000000-0000-4000-8000-000000000005', price: '1.00', costPrice: '0.50', isActive: true,
    }));
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(Warehouse.build({ id: warehouseId, name: 'Main', code: 'MAIN', isActive: true }));
    const update = jest.spyOn(record, 'update').mockImplementation(async (values) => { Object.assign(record, values); return record; });
    const createMovement = jest.spyOn(StockMovement, 'create').mockImplementation(async (values) => StockMovement.build({
      id: inventoryId,
      inventoryId,
      movementType: MovementType.StockIn,
      quantityDelta: values?.quantityDelta as number,
      previousQuantity: values?.previousQuantity as number,
      newQuantity: values?.newQuantity as number,
      performedBy: userId,
      referenceNumber: null,
      transferId: null,
      notes: null,
      createdAt: new Date(),
    }));

    const result = await stockIn({ inventoryId, quantity: 4 }, userId);
    expect(result.inventory.quantity).toBe(7);
    expect(result.inventory).toMatchObject({ reservedQuantity: 0, availableQuantity: 7 });
    expect(result.movement).toMatchObject({ quantityDelta: 4, previousQuantity: 3, newQuantity: 7, performedBy: userId });
    expect(update).toHaveBeenCalledWith(
      { quantity: 7, reservedQuantity: 0 },
      expect.objectContaining({ stockMovementWrite: true, reservationWrite: true, transaction: tx }),
    );
    expect(createMovement).toHaveBeenCalledWith(expect.objectContaining({ movementType: MovementType.StockIn }), expect.objectContaining({ transaction: tx }));
  });

  it('blocks direct inventory quantity updates outside the stock movement service', async () => {
    const record = inventory();
    record.quantity = 4;
    const runHooks = (Inventory as unknown as { runHooks: (...args: unknown[]) => Promise<void> }).runHooks.bind(Inventory);
    await expect(runHooks('beforeUpdate', record, {})).rejects.toThrow('only be changed through a stock movement');
    await expect(runHooks('beforeUpdate', record, { stockMovementWrite: true })).resolves.toBeUndefined();
  });

  it('blocks direct reservation updates and maintains the physical-stock invariant', async () => {
    const record = inventory();
    record.changed('quantity', false);
    record.reservedQuantity = 2;
    const runHooks = (Inventory as unknown as { runHooks: (...args: unknown[]) => Promise<void> }).runHooks.bind(Inventory);
    await expect(runHooks('beforeUpdate', record, {})).rejects.toThrow('only be changed through reservation operations');
    await expect(runHooks('beforeUpdate', record, { reservationWrite: true })).resolves.toBeUndefined();
    record.quantity = 1;
    await expect(runHooks('beforeUpdate', record, { stockMovementWrite: true, reservationWrite: true })).rejects.toThrow('Reserved quantity cannot exceed physical inventory');
  });
});
