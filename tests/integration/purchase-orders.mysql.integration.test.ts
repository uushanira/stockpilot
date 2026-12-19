import { randomUUID } from 'node:crypto';
import { sequelize } from '../../src/config/database';
import {
  AuditLog, Category, GoodsReceipt, GoodsReceiptItem, Inventory, OutboxEvent, Product, PurchaseOrder,
  PurchaseOrderItem, PurchaseOrderStatus, StockMovement, Supplier, User, Warehouse,
} from '../../src/models';
import { UserRole } from '../../src/models/user-role';
import { approvePurchaseOrder, createPurchaseOrder, receivePurchaseOrder } from '../../src/services/purchase-orders';

const configuredTestDatabase = process.env.STOCKPILOT_MYSQL_TEST_DB;
const integrationEnabled = process.env.STOCKPILOT_MYSQL_INTEGRATION === '1'
  && process.env.NODE_ENV === 'test'
  && Boolean(configuredTestDatabase)
  && process.env.DB_NAME === configuredTestDatabase
  && /(?:_test|_integration)$/i.test(configuredTestDatabase ?? '');
const integrationDescribe = integrationEnabled ? describe : describe.skip;

describe('MySQL purchase order receipt integration (dedicated test database only)', () => {
  let suffix: string;
  let category: Category;
  let product: Product;
  let warehouse: Warehouse;
  let supplier: Supplier;
  let user: User;
  let orderId: string;
  let itemId: string;

  beforeAll(async () => {
    if (!integrationEnabled) return;
    if (process.env.DB_NAME !== configuredTestDatabase || process.env.NODE_ENV !== 'test') {
      throw new Error('MySQL integration tests require NODE_ENV=test and DB_NAME matching STOCKPILOT_MYSQL_TEST_DB');
    }
    await sequelize.authenticate();
  });

  beforeEach(async () => {
    if (!integrationEnabled) return;
    suffix = randomUUID();
    category = await Category.create({ name: `PO integration ${suffix}` });
    product = await Product.create({ name: 'Integration purchase product', sku: `PO-${suffix}`, categoryId: category.id, price: '2.00', costPrice: '1.00', isActive: true });
    warehouse = await Warehouse.create({ name: `PO integration ${suffix}`, code: `PO-${suffix}`, isActive: true });
    supplier = await Supplier.create({ code: `PO-${suffix}`, name: 'Integration supplier', isActive: true });
    user = await User.create({ name: 'PO Integration User', email: `po-${suffix}@example.test`, passwordHash: 'integration-test-hash', role: UserRole.Admin });
    const order = await createPurchaseOrder({
      supplierId: supplier.id,
      warehouseId: warehouse.id,
      items: [{ productId: product.id, orderedQuantity: 10, unitPrice: '1.25' }],
    }, user.id);
    orderId = order.id;
    itemId = order.items![0].id;
    await approvePurchaseOrder(orderId, user.id);
  });

  afterEach(async () => {
    if (!integrationEnabled) return;
    const orderIds = user
      ? (await PurchaseOrder.findAll({ where: { createdBy: user.id }, attributes: ['id'] })).map((row) => row.id)
      : orderId ? [orderId] : [];
    const receipts = orderIds.length ? await GoodsReceipt.findAll({ where: { purchaseOrderId: orderIds }, attributes: ['id'] }) : [];
    const receiptIds = receipts.map((receipt) => receipt.id);
    if (receiptIds.length) await GoodsReceiptItem.destroy({ where: { goodsReceiptId: receiptIds } });
    const inventoryIds = product && warehouse
      ? (await Inventory.findAll({ where: { productId: product.id, warehouseId: warehouse.id }, attributes: ['id'] })).map((row) => row.id)
      : [];
    if (inventoryIds.length) await StockMovement.destroy({ where: { inventoryId: inventoryIds } });
    if (orderIds.length) await GoodsReceipt.destroy({ where: { purchaseOrderId: orderIds } });
    if (orderIds.length) await PurchaseOrderItem.destroy({ where: { purchaseOrderId: orderIds } });
    if (orderIds.length) await PurchaseOrder.destroy({ where: { id: orderIds } });
    if (inventoryIds.length) await Inventory.destroy({ where: { id: inventoryIds } });
    if (inventoryIds.length) await OutboxEvent.destroy({ where: { aggregateId: inventoryIds } });
    if (user) await sequelize.query('DELETE FROM `audit_logs` WHERE `user_id` = :userId', { replacements: { userId: user.id } });
    if (product) await Product.destroy({ where: { id: product.id } });
    if (supplier) await Supplier.destroy({ where: { id: supplier.id } });
    if (warehouse) await Warehouse.destroy({ where: { id: warehouse.id } });
    if (category) await Category.destroy({ where: { id: category.id } });
    if (orderIds.length) await OutboxEvent.destroy({ where: { aggregateId: orderIds } });
    if (user) await User.destroy({ where: { id: user.id } });
  });

  afterAll(async () => {
    if (integrationEnabled) await sequelize.close();
  });

  integrationDescribe('transaction integrity and row locking', () => {
    it('supports partial and full receipts, multiple GRNs, and idempotent retries', async () => {
      const partialInput = { items: [{ purchaseOrderItemId: itemId, receivedQuantity: 4 }] };
      const first = await receivePurchaseOrder(orderId, partialInput, user.id, `partial-${suffix}`);
      const replay = await receivePurchaseOrder(orderId, partialInput, user.id, `partial-${suffix}`);
      expect(replay.id).toBe(first.id);
      expect(await GoodsReceipt.count({ where: { purchaseOrderId: orderId } })).toBe(1);

      const second = await receivePurchaseOrder(orderId, { items: [{ purchaseOrderItemId: itemId, receivedQuantity: 6 }] }, user.id, `complete-${suffix}`);
      expect(second.id).not.toBe(first.id);
      expect((await PurchaseOrder.findByPk(orderId))?.status).toBe(PurchaseOrderStatus.Received);
      expect((await PurchaseOrderItem.findByPk(itemId))?.receivedQuantity).toBe(10);
      const inventory = await Inventory.findOne({ where: { productId: product.id, warehouseId: warehouse.id } });
      expect(inventory?.quantity).toBe(10);
      expect(await StockMovement.count({ where: { inventoryId: inventory!.id } })).toBe(2);
    });

    it('rejects over-receiving without writing receipt or stock data', async () => {
      await expect(receivePurchaseOrder(orderId, { items: [{ purchaseOrderItemId: itemId, receivedQuantity: 11 }] }, user.id, `over-${suffix}`))
        .rejects.toMatchObject({ statusCode: 409 });
      expect(await GoodsReceipt.count({ where: { purchaseOrderId: orderId } })).toBe(0);
      expect((await PurchaseOrderItem.findByPk(itemId))?.receivedQuantity).toBe(0);
      expect(await Inventory.count({ where: { productId: product.id, warehouseId: warehouse.id } })).toBe(0);
    });

    it('rolls back receipt, stock and PO changes when movement history creation fails', async () => {
      const createMovement = jest.spyOn(StockMovement, 'create').mockRejectedValueOnce(new Error('injected movement failure'));
      await expect(receivePurchaseOrder(orderId, { items: [{ purchaseOrderItemId: itemId, receivedQuantity: 4 }] }, user.id, `rollback-${suffix}`))
        .rejects.toThrow('injected movement failure');
      createMovement.mockRestore();

      const order = await PurchaseOrder.findByPk(orderId);
      const item = await PurchaseOrderItem.findByPk(itemId);
      expect(order?.status).toBe(PurchaseOrderStatus.Approved);
      expect(item?.receivedQuantity).toBe(0);
      expect(await GoodsReceipt.count({ where: { purchaseOrderId: orderId } })).toBe(0);
      expect(await Inventory.count({ where: { productId: product.id, warehouseId: warehouse.id } })).toBe(0);
      const inventoryIds = (await Inventory.findAll({ where: { productId: product.id, warehouseId: warehouse.id }, attributes: ['id'] })).map((record) => record.id);
      if (inventoryIds.length) expect(await StockMovement.count({ where: { inventoryId: inventoryIds } })).toBe(0);
    });

    it('serializes concurrent receipts and prevents over-receiving', async () => {
      const results = await Promise.allSettled([
        receivePurchaseOrder(orderId, { items: [{ purchaseOrderItemId: itemId, receivedQuantity: 7 }] }, user.id, `concurrent-a-${suffix}`),
        receivePurchaseOrder(orderId, { items: [{ purchaseOrderItemId: itemId, receivedQuantity: 5 }] }, user.id, `concurrent-b-${suffix}`),
      ]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
      const item = await PurchaseOrderItem.findByPk(itemId);
      const inventory = await Inventory.findOne({ where: { productId: product.id, warehouseId: warehouse.id } });
      expect(item?.receivedQuantity).toBeGreaterThan(0);
      expect(item?.receivedQuantity).toBeLessThanOrEqual(10);
      expect(inventory?.quantity).toBe(item?.receivedQuantity);
      expect(await StockMovement.count({ where: { inventoryId: inventory!.id } })).toBe(1);
    });
  });
});
