import jwt from 'jsonwebtoken';
import request from 'supertest';
import { Op, UniqueConstraintError } from 'sequelize';
import app from '../src/app';
import { env } from '../src/config/env';
import { Inventory, MovementType, Product, StockMovement, User, Warehouse } from '../src/models';
import { AuditLog, OutboxEvent } from '../src/models/phase8';
import { UserRole } from '../src/models/user-role';
import { mockPhase8Persistence } from './support/phase8-persistence';

const userId = 'a0000000-0000-4000-8000-000000000001';
const inventoryId = 'a0000000-0000-4000-8000-000000000002';
const productId = 'a0000000-0000-4000-8000-000000000003';
const warehouseId = 'a0000000-0000-4000-8000-000000000004';
const otherWarehouseId = 'a0000000-0000-4000-8000-000000000005';
const movementId = 'a0000000-0000-4000-8000-000000000006';
const transaction = { LOCK: { UPDATE: 'UPDATE' } } as never;

const makeInventory = (overrides: Record<string, unknown> = {}) => Inventory.build({
  id: inventoryId,
  productId,
  warehouseId,
  quantity: 0,
  reorderLevel: 5,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
} as never);

const makeProduct = (overrides: Record<string, unknown> = {}) => Product.build({
  id: productId, name: 'Steel Bolt', sku: 'BOLT-01', price: '2.00', costPrice: '1.00', categoryId: 'b0000000-0000-4000-8000-000000000001', isActive: true, ...overrides,
} as never);

const makeWarehouse = (id = warehouseId, overrides: Record<string, unknown> = {}) => Warehouse.build({
  id, name: 'Central', code: 'CENTRAL', isActive: true, ...overrides,
} as never);

const makeMovement = (overrides: Record<string, unknown> = {}) => StockMovement.build({
  id: movementId,
  inventoryId,
  movementType: MovementType.StockIn,
  quantityDelta: 8,
  previousQuantity: 0,
  newQuantity: 8,
  referenceNumber: null,
  transferId: null,
  notes: null,
  performedBy: userId,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
} as never);

const tokenFor = (role: UserRole) => {
  jest.spyOn(User, 'findByPk').mockResolvedValue(User.build({
    id: userId, name: 'Inventory Tester', email: 'inventory@example.com', passwordHash: 'not-used', role,
  }));
  return jwt.sign({ role }, env.JWT_SECRET, { subject: userId, expiresIn: '1h' });
};
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const mockTransaction = () => mockPhase8Persistence(transaction);

describe('Inventory and stock movement API', () => {
  beforeEach(() => { mockPhase8Persistence(transaction); });
  afterEach(() => jest.restoreAllMocks());

  it('requires authentication and allows Staff to read inventory', async () => {
    expect((await request(app).get('/api/v1/inventory')).status).toBe(401);
    const staff = tokenFor(UserRole.Staff);
    jest.spyOn(Inventory, 'findAndCountAll').mockResolvedValue({ count: 1, rows: [makeInventory()] } as never);
    const response = await request(app).get('/api/v1/inventory').set(auth(staff));
    expect(response.status).toBe(200);
    expect(response.body.data.inventory[0]).toMatchObject({ quantity: 0, reservedQuantity: 0, availableQuantity: 0, reorderLevel: 5, isLowStock: true });
    const detailStaff = tokenFor(UserRole.Staff);
    jest.spyOn(Inventory, 'findByPk').mockResolvedValue(makeInventory());
    const detail = await request(app).get(`/api/v1/inventory/${inventoryId}`).set(auth(detailStaff));
    expect(detail.status).toBe(200);
    expect(detail.body.data.inventory.id).toBe(inventoryId);
    const writeStaff = tokenFor(UserRole.Staff);
    const denied = await request(app).post('/api/v1/inventory/stock-in').set(auth(writeStaff)).send({ inventoryId, quantity: 3 });
    expect(denied.status).toBe(403);
  });

  it('creates zero-quantity inventory for Managers and prevents duplicates', async () => {
    mockTransaction();
    jest.spyOn(Product, 'findByPk').mockResolvedValue(makeProduct());
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(makeWarehouse());
    const create = jest.spyOn(Inventory, 'create').mockResolvedValue(makeInventory());
    jest.spyOn(Inventory, 'findByPk').mockResolvedValue(makeInventory());
    const manager = tokenFor(UserRole.Manager);
    const response = await request(app).post('/api/v1/inventory').set(auth(manager)).send({ productId, warehouseId, reorderLevel: 5 });
    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ quantity: 0, reorderLevel: 5 }), expect.objectContaining({ transaction }));
    expect((create.mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);
    expect((jest.mocked(AuditLog.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);
    expect((jest.mocked(OutboxEvent.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);

    jest.restoreAllMocks();
    mockPhase8Persistence(transaction);
    mockTransaction();
    jest.spyOn(Product, 'findByPk').mockResolvedValue(makeProduct());
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(makeWarehouse());
    jest.spyOn(Inventory, 'create').mockRejectedValue(new UniqueConstraintError({ errors: [], fields: { product_id: productId, warehouse_id: warehouseId } }));
    const manager2 = tokenFor(UserRole.Manager);
    const duplicate = await request(app).post('/api/v1/inventory').set(auth(manager2)).send({ productId, warehouseId });
    expect(duplicate.status).toBe(409);
  });

  it('rejects inventory creation for Staff and invalid request fields', async () => {
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).post('/api/v1/inventory').set(auth(staff)).send({ productId, warehouseId })).status).toBe(403);
    jest.restoreAllMocks();
    mockPhase8Persistence(transaction);
    const manager = tokenFor(UserRole.Manager);
    const bad = await request(app).post('/api/v1/inventory').set(auth(manager)).send({ productId, warehouseId, quantity: 20 });
    expect(bad.status).toBe(400);
  });

  it('filters inventory by product, warehouse, search and low stock using symbol-aware predicates', async () => {
    const staff = tokenFor(UserRole.Staff);
    const find = jest.spyOn(Inventory, 'findAndCountAll').mockResolvedValue({ count: 1, rows: [makeInventory()] } as never);
    const response = await request(app).get('/api/v1/inventory')
      .query({ productId, warehouseId, search: 'bolt', lowStock: 'true', page: '2', pageSize: '10' }).set(auth(staff));
    expect(response.status).toBe(200);
    expect(response.body.data.pagination).toEqual({ page: 2, pageSize: 10, total: 1, totalPages: 1 });
    const options = find.mock.calls[0][0] as { where: Record<PropertyKey, unknown>; include: Array<Record<string, unknown>>; limit: number; offset: number };
    expect(options.where[Op.and]).toEqual(expect.arrayContaining([
      { productId }, { warehouseId },
      expect.objectContaining({ attribute: expect.anything(), logic: expect.anything() }),
    ]));
    const lowStock = (options.where[Op.and] as Array<{ comparator?: symbol; attribute?: { col?: string }; logic?: { col?: string } }>).find((item) => item.comparator === Op.lte);
    expect(lowStock).toBeDefined();
    expect(lowStock).toMatchObject({ attribute: { col: 'Inventory.quantity' }, comparator: Op.lte, logic: { col: 'Inventory.reorder_level' } });
    const productInclude = options.include[0] as { where: { [Op.or]: Array<{ logic: { [Op.like]: string } }> }; required: boolean };
    expect(productInclude.required).toBe(true);
    expect(productInclude.where[Op.or].map((condition) => condition.logic[Op.like])).toEqual(['%bolt%', '%bolt%']);
    expect(options.limit).toBe(10);
    expect(options.offset).toBe(10);
  });

  it('returns low-stock rows with the quantity-to-reorder comparison', async () => {
    const staff = tokenFor(UserRole.Staff);
    const find = jest.spyOn(Inventory, 'findAndCountAll').mockResolvedValue({ count: 0, rows: [] } as never);
    const response = await request(app).get('/api/v1/inventory/low-stock').set(auth(staff));
    expect(response.status).toBe(200);
    const where = (find.mock.calls[0][0] as { where: { [Op.and]: Array<{ comparator?: symbol; attribute?: { col?: string }; logic?: { col?: string } }> } }).where;
    expect(where[Op.and]).toContainEqual(expect.objectContaining({
      attribute: { col: 'Inventory.quantity' }, comparator: Op.lte, logic: { col: 'Inventory.reorder_level' },
    }));

    find.mockClear();
    const nonLow = await request(app).get('/api/v1/inventory').query({ lowStock: 'false' }).set(auth(staff));
    expect(nonLow.status).toBe(200);
    const nonLowWhere = (find.mock.calls[0][0] as { where: { [Op.and]: Array<{ comparator?: symbol; attribute?: { col?: string }; logic?: { col?: string } }> } }).where;
    expect(nonLowWhere[Op.and]).toContainEqual(expect.objectContaining({
      attribute: { col: 'Inventory.quantity' }, comparator: Op.gt, logic: { col: 'Inventory.reorder_level' },
    }));
  });

  it('allows reorder-level updates for Manager and rejects Staff', async () => {
    const manager = tokenFor(UserRole.Manager);
    const record = makeInventory();
    jest.spyOn(Inventory, 'findByPk').mockResolvedValue(record);
    jest.spyOn(record, 'update').mockImplementation(async (values) => { Object.assign(record, values); return record; });
    const response = await request(app).patch(`/api/v1/inventory/${inventoryId}/reorder-level`).set(auth(manager)).send({ reorderLevel: 12 });
    expect(response.status).toBe(200);
    expect(response.body.data.inventory.reorderLevel).toBe(12);

    jest.restoreAllMocks();
    mockPhase8Persistence(transaction);
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).patch(`/api/v1/inventory/${inventoryId}/reorder-level`).set(auth(staff)).send({ reorderLevel: 2 })).status).toBe(403);
  });

  it('records stock IN and OUT atomically with actor and before/after quantities', async () => {
    mockTransaction();
    const record = makeInventory({ quantity: 2 });
    const findByPk = jest.spyOn(Inventory, 'findByPk');
    findByPk.mockResolvedValue(record);
    jest.spyOn(Product, 'findByPk').mockResolvedValue(makeProduct());
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(makeWarehouse());
    jest.spyOn(record, 'update').mockImplementation(async (values) => { Object.assign(record, values); return record; });
    const createMovement = jest.spyOn(StockMovement, 'create').mockImplementation(async (values) => makeMovement(values as never));
    const manager = tokenFor(UserRole.Manager);
    const response = await request(app).post('/api/v1/inventory/stock-in').set(auth(manager)).send({ inventoryId, quantity: 6 });
    expect(response.status).toBe(201);
    expect(response.body.data.inventory.quantity).toBe(8);
    expect(response.body.data.movement).toMatchObject({ quantityDelta: 6, previousQuantity: 2, newQuantity: 8, performedBy: userId, movementType: 'STOCK_IN' });
    expect(createMovement).toHaveBeenCalledWith(expect.objectContaining({ performedBy: userId, movementType: MovementType.StockIn }), expect.anything());

    const manager2 = tokenFor(UserRole.Manager);
    const stockOut = await request(app).post('/api/v1/inventory/stock-out').set(auth(manager2)).send({ inventoryId, quantity: 3 });
    expect(stockOut.status).toBe(201);
    expect(stockOut.body.data.inventory.quantity).toBe(5);
    expect(stockOut.body.data.movement).toMatchObject({ quantityDelta: -3, previousQuantity: 8, newQuantity: 5, movementType: 'STOCK_OUT' });
  });

  it('rejects non-positive quantities and insufficient stock without writing a movement', async () => {
    const manager = tokenFor(UserRole.Manager);
    const invalid = await request(app).post('/api/v1/inventory/stock-in').set(auth(manager)).send({ inventoryId, quantity: 0 });
    expect(invalid.status).toBe(400);

    jest.restoreAllMocks();
    mockPhase8Persistence(transaction);
    mockTransaction();
    const record = makeInventory({ quantity: 2 });
    jest.spyOn(Inventory, 'findByPk').mockResolvedValue(record);
    jest.spyOn(Product, 'findByPk').mockResolvedValue(makeProduct());
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(makeWarehouse());
    const update = jest.spyOn(record, 'update');
    const movement = jest.spyOn(StockMovement, 'create');
    const manager2 = tokenFor(UserRole.Manager);
    const response = await request(app).post('/api/v1/inventory/stock-out').set(auth(manager2)).send({ inventoryId, quantity: 3 });
    expect(response.status).toBe(409);
    expect(update).not.toHaveBeenCalled();
    expect(movement).not.toHaveBeenCalled();
  });

  it('records adjustments with required reasons and signed deltas', async () => {
    mockTransaction();
    const record = makeInventory({ quantity: 4 });
    jest.spyOn(Inventory, 'findByPk').mockResolvedValue(record);
    jest.spyOn(Product, 'findByPk').mockResolvedValue(makeProduct());
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(makeWarehouse());
    jest.spyOn(record, 'update').mockImplementation(async (values) => { Object.assign(record, values); return record; });
    jest.spyOn(StockMovement, 'create').mockImplementation(async (values) => makeMovement(values as never));
    const manager = tokenFor(UserRole.Manager);
    const bad = await request(app).post('/api/v1/inventory/adjustment').set(auth(manager)).send({ inventoryId, newQuantity: 7 });
    expect(bad.status).toBe(400);

    const good = await request(app).post('/api/v1/inventory/adjustment').set(auth(manager)).send({ inventoryId, newQuantity: 1, reason: 'Damaged stock count' });
    expect(good.status).toBe(201);
    expect(good.body.data.inventory.quantity).toBe(1);
    expect(good.body.data.movement).toMatchObject({ movementType: 'ADJUSTMENT', quantityDelta: -3, previousQuantity: 4, newQuantity: 1, notes: 'Damaged stock count' });
  });

  it('creates linked transfer movements and rejects same-warehouse transfers', async () => {
    mockTransaction();
    const source = makeInventory({ id: inventoryId, warehouseId, quantity: 10 });
    const destination = makeInventory({ id: otherWarehouseId, warehouseId: otherWarehouseId, quantity: 2 });
    jest.spyOn(Product, 'findByPk').mockResolvedValue(makeProduct());
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValueOnce(makeWarehouse()).mockResolvedValueOnce(makeWarehouse(otherWarehouseId));
    jest.spyOn(Inventory, 'findOne').mockResolvedValue(source);
    jest.spyOn(Inventory, 'findOrCreate').mockResolvedValue([destination, false]);
    jest.spyOn(Inventory, 'findByPk').mockImplementation(async (id) => id === inventoryId ? source : destination);
    jest.spyOn(source, 'update').mockImplementation(async (values) => { Object.assign(source, values); return source; });
    jest.spyOn(destination, 'update').mockImplementation(async (values) => { Object.assign(destination, values); return destination; });
    jest.spyOn(StockMovement, 'create').mockImplementation(async (values) => makeMovement(values as never));
    const manager = tokenFor(UserRole.Manager);
    const response = await request(app).post('/api/v1/inventory/transfer').set(auth(manager)).send({
      productId, sourceWarehouseId: warehouseId, destinationWarehouseId: otherWarehouseId, quantity: 4,
    });
    expect(response.status).toBe(201);
    expect(response.body.data.source.quantity).toBe(6);
    expect(response.body.data.destination.quantity).toBe(6);
    expect(response.body.data.movements).toHaveLength(2);
    expect(response.body.data.movements.map((movement: { movementType: string }) => movement.movementType)).toEqual(['TRANSFER_OUT', 'TRANSFER_IN']);
    expect(response.body.data.movements[0].transferId).toBe(response.body.data.transferId);
    expect(response.body.data.movements[1].transferId).toBe(response.body.data.transferId);

    const invalid = await request(app).post('/api/v1/inventory/transfer').set(auth(manager)).send({
      productId, sourceWarehouseId: warehouseId, destinationWarehouseId: warehouseId, quantity: 1,
    });
    expect(invalid.status).toBe(400);
  });

  it('lists immutable movement history and returns individual movement details', async () => {
    const staff = tokenFor(UserRole.Staff);
    jest.spyOn(StockMovement, 'findAndCountAll').mockResolvedValue({ count: 1, rows: [makeMovement()] } as never);
    const list = await request(app).get('/api/v1/stock-movements').query({ movementType: 'STOCK_IN', page: '1' }).set(auth(staff));
    expect(list.status).toBe(200);
    expect(list.body.data.movements[0]).toMatchObject({ movementType: 'STOCK_IN', performedBy: userId });
    jest.spyOn(StockMovement, 'findByPk').mockResolvedValue(makeMovement());
    const detail = await request(app).get(`/api/v1/stock-movements/${movementId}`).set(auth(staff));
    expect(detail.status).toBe(200);
    expect(detail.body.data.movement.id).toBe(movementId);
    expect((await request(app).patch(`/api/v1/stock-movements/${movementId}`).set(auth(staff)).send({ notes: 'changed' })).status).toBe(404);
  });
});
