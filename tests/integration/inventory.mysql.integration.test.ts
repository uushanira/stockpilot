import { randomUUID } from 'node:crypto';
import { AuditLog, Category, Inventory, OutboxEvent, Product, StockMovement, User, Warehouse } from '../../src/models';
import { UserRole } from '../../src/models/user-role';
import { sequelize } from '../../src/config/database';
import { createInventory, listInventory, stockIn, updateReorderLevel } from '../../src/services/inventory';

const configuredTestDatabase = process.env.STOCKPILOT_MYSQL_TEST_DB;
const integrationEnabled = process.env.STOCKPILOT_MYSQL_INTEGRATION === '1'
  && process.env.NODE_ENV === 'test'
  && Boolean(configuredTestDatabase)
  && process.env.DB_NAME === configuredTestDatabase
  && /(?:_test|_integration)$/i.test(configuredTestDatabase ?? '');
const integrationDescribe = integrationEnabled ? describe : describe.skip;

describe('MySQL inventory transaction integration (dedicated test database only)', () => {
  let category: Category;
  let product: Product;
  let sourceWarehouse: Warehouse;
  let user: User;
  let inventory: Inventory;

  beforeAll(async () => {
    if (!integrationEnabled) return;
    if (process.env.DB_NAME !== configuredTestDatabase || process.env.NODE_ENV !== 'test') {
      throw new Error('MySQL integration tests require NODE_ENV=test and DB_NAME matching STOCKPILOT_MYSQL_TEST_DB');
    }
    await sequelize.authenticate();
  });

  beforeEach(async () => {
    if (!integrationEnabled) return;
    const suffix = randomUUID();
    category = await Category.create({ name: `Integration ${suffix}` });
    product = await Product.create({
      name: 'Integration inventory item',
      sku: `IT-${suffix}`,
      categoryId: category.id,
      price: '1.00',
      costPrice: '0.50',
      isActive: true,
    });
    sourceWarehouse = await Warehouse.create({ name: `Integration ${suffix}`, code: `IT-${suffix}` });
    user = await User.create({
      name: 'Integration Test User',
      email: `integration-${suffix}@example.test`,
      passwordHash: 'integration-test-hash',
      role: UserRole.Admin,
    });
    const created = await createInventory(product.id, sourceWarehouse.id, 0, user.id);
    inventory = (await Inventory.findByPk(created.id))!;
  });

  afterEach(async () => {
    if (!integrationEnabled) return;
    const inventoryIds = product && sourceWarehouse
      ? (await Inventory.findAll({ where: { productId: product.id, warehouseId: sourceWarehouse.id }, attributes: ['id'] })).map((row) => row.id)
      : inventory ? [inventory.id] : [];
    if (inventoryIds.length) await StockMovement.destroy({ where: { inventoryId: inventoryIds } });
    if (inventoryIds.length) await Inventory.destroy({ where: { id: inventoryIds } });
    if (inventoryIds.length) await OutboxEvent.destroy({ where: { aggregateId: inventoryIds } });
    if (user) await sequelize.query('DELETE FROM `audit_logs` WHERE `user_id` = :userId', { replacements: { userId: user.id } });
    if (product) await Product.destroy({ where: { id: product.id } });
    if (sourceWarehouse) await Warehouse.destroy({ where: { id: sourceWarehouse.id } });
    if (category) await Category.destroy({ where: { id: category.id } });
    if (user) await User.destroy({ where: { id: user.id } });
  });

  afterAll(async () => {
    if (integrationEnabled) await sequelize.close();
  });

  integrationDescribe('transaction integrity and row locking', () => {
    it('filters low stock at, below, and above the threshold in MySQL count and row queries', async () => {
      const query = { page: 1, pageSize: 1, search: 'integration inventory item' };
      const lowStock = () => listInventory({ ...query, lowStock: true });
      const notLowStock = () => listInventory({ ...query, lowStock: false });

      await updateReorderLevel(inventory.id, 20);
      await stockIn({ inventoryId: inventory.id, quantity: 19 }, user.id);
      let low = await lowStock();
      let normal = await notLowStock();
      expect(low.pagination.total).toBe(1);
      expect(low.inventory.map((row) => row.id)).toContain(inventory.id);
      expect(normal.pagination.total).toBe(0);
      const secondPage = await listInventory({ ...query, page: 2, lowStock: true });
      expect(secondPage.pagination.total).toBe(1);
      expect(secondPage.inventory).toHaveLength(0);

      await stockIn({ inventoryId: inventory.id, quantity: 1 }, user.id);
      low = await lowStock();
      normal = await notLowStock();
      expect(low.pagination.total).toBe(1);
      expect(low.inventory.map((row) => row.id)).toContain(inventory.id);
      expect(normal.pagination.total).toBe(0);

      await stockIn({ inventoryId: inventory.id, quantity: 1 }, user.id);
      low = await listInventory({ ...query, forceLowStock: true });
      normal = await notLowStock();
      expect(low.pagination.total).toBe(0);
      expect(normal.pagination.total).toBe(1);
      expect(normal.inventory.map((row) => row.id)).toContain(inventory.id);
    });

    it('persists audit creation time for the inventory mutation', async () => {
      const audit = await AuditLog.findOne({ where: { entityType: 'inventory', entityId: inventory.id, action: 'CREATE' } });
      expect(audit).not.toBeNull();
      expect(audit?.createdAt).toBeInstanceOf(Date);
      expect(audit?.userId).toBe(user.id);
      expect(audit?.newValues).toMatchObject({ productId: product.id, warehouseId: sourceWarehouse.id });
    });

    it('rolls back audit and outbox writes with a failed stock mutation', async () => {
      const auditCount = await AuditLog.count({ where: { entityType: 'inventory', entityId: inventory.id } });
      const outboxCount = await OutboxEvent.count({ where: { aggregateId: inventory.id } });
      jest.spyOn(OutboxEvent, 'create').mockRejectedValueOnce(new Error('injected outbox failure'));
      await expect(stockIn({ inventoryId: inventory.id, quantity: 5 }, user.id)).rejects.toThrow('injected outbox failure');
      jest.restoreAllMocks();
      expect((await Inventory.findByPk(inventory.id))?.quantity).toBe(0);
      expect(await StockMovement.count({ where: { inventoryId: inventory.id } })).toBe(0);
      expect(await AuditLog.count({ where: { entityType: 'inventory', entityId: inventory.id } })).toBe(auditCount);
      expect(await OutboxEvent.count({ where: { aggregateId: inventory.id } })).toBe(outboxCount);
    });

    it('rolls back the quantity update when movement history insertion fails', async () => {
      const createMovement = jest.spyOn(StockMovement, 'create').mockRejectedValueOnce(new Error('injected history write failure'));
      await expect(stockIn({ inventoryId: inventory.id, quantity: 11 }, user.id)).rejects.toThrow('injected history write failure');
      createMovement.mockRestore();

      const reloaded = await Inventory.findByPk(inventory.id);
      expect(reloaded?.quantity).toBe(0);
      expect(await StockMovement.count({ where: { inventoryId: inventory.id } })).toBe(0);
    });

    it('serializes concurrent stock additions without losing quantity updates', async () => {
      await Promise.all([
        stockIn({ inventoryId: inventory.id, quantity: 7 }, user.id),
        stockIn({ inventoryId: inventory.id, quantity: 9 }, user.id),
      ]);
      const reloaded = await Inventory.findByPk(inventory.id);
      expect(reloaded?.quantity).toBe(16);
      expect(await StockMovement.count({ where: { inventoryId: inventory.id } })).toBe(2);
    });
  });
});
