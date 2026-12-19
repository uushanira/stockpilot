import { randomUUID } from 'node:crypto';
import { sequelize } from '../../src/config/database';
import {
  AuditLog, Category, Customer, GoodsReceipt, GoodsReceiptItem, Inventory, OutboxEvent, Product, PurchaseOrder,
  PurchaseOrderItem, SalesOrder, SalesOrderItem, SalesOrderStatus, SalesShipment,
  SalesShipmentItem, StockMovement, Supplier, User, Warehouse,
} from '../../src/models';
import { UserRole } from '../../src/models/user-role';
import { createInventory, stockIn, stockOut, transferStock, adjustStock } from '../../src/services/inventory';
import { approvePurchaseOrder, createPurchaseOrder, receivePurchaseOrder } from '../../src/services/purchase-orders';
import { cancelSalesOrder, confirmSalesOrder, createSalesOrder, fulfillSalesOrder } from '../../src/services/sales-orders';

const testDatabase = process.env.STOCKPILOT_MYSQL_TEST_DB;
const enabled = process.env.STOCKPILOT_MYSQL_INTEGRATION === '1'
  && process.env.NODE_ENV === 'test'
  && Boolean(testDatabase)
  && process.env.DB_NAME === testDatabase
  && /(?:_test|_integration)$/i.test(testDatabase ?? '');
const integrationDescribe = enabled ? describe : describe.skip;

describe('MySQL sales order reservations and fulfilment (dedicated test database only)', () => {
  let suffix: string;
  let category: Category;
  let product: Product;
  let warehouse: Warehouse;
  let secondWarehouse: Warehouse;
  let customer: Customer;
  let supplier: Supplier;
  let user: User;
  let inventoryId: string;
  let salesOrderId: string;
  let salesOrderItemId: string;
  let purchaseOrderId: string | undefined;

  const makeOrder = (orderedQuantity: number) => createSalesOrder({
    customerId: customer.id,
    warehouseId: warehouse.id,
    items: [{ productId: product.id, orderedQuantity, unitPrice: '1.25' }],
  }, user.id);

  beforeAll(async () => {
    if (!enabled) return;
    if (process.env.NODE_ENV !== 'test' || process.env.DB_NAME !== testDatabase) throw new Error('Sales integration tests require the dedicated test database safeguards');
    await sequelize.authenticate();
  });

  beforeEach(async () => {
    if (!enabled) return;
    purchaseOrderId = undefined;
    suffix = randomUUID();
    category = await Category.create({ name: `Sales integration ${suffix}` });
    product = await Product.create({ name: 'Integration sales item', sku: `SO-${suffix}`, categoryId: category.id, price: '2.00', costPrice: '1.00', isActive: true });
    warehouse = await Warehouse.create({ name: `Sales warehouse ${suffix}`, code: `SO-${suffix}`, isActive: true });
    secondWarehouse = await Warehouse.create({ name: `Sales destination ${suffix}`, code: `SD-${suffix}`, isActive: true });
    customer = await Customer.create({ code: `SO-${suffix}`, name: 'Integration customer', isActive: true });
    supplier = await Supplier.create({ code: `SO-${suffix}`, name: 'Integration supplier', isActive: true });
    user = await User.create({ name: 'Sales Integration User', email: `sales-${suffix}@example.test`, passwordHash: 'integration-test-hash', role: UserRole.Admin });
    const inventory = await createInventory(product.id, warehouse.id, 0, user.id);
    inventoryId = inventory.id;
    await stockIn({ inventoryId, quantity: 20 }, user.id);
    const order = await makeOrder(10);
    salesOrderId = order.id;
    salesOrderItemId = order.items![0].id;
  });

  afterEach(async () => {
    if (!enabled) return;
    const salesOrderIds = user ? (await SalesOrder.findAll({ where: { createdBy: user.id }, attributes: ['id'] })).map((row) => row.id) : [];
    if (salesOrderIds.length) {
      const salesItemIds = (await SalesOrderItem.findAll({ where: { salesOrderId: salesOrderIds }, attributes: ['id'] })).map((row) => row.id);
      const shipmentIds = (await SalesShipment.findAll({ where: { salesOrderId: salesOrderIds }, attributes: ['id'] })).map((row) => row.id);
      if (shipmentIds.length) await SalesShipmentItem.destroy({ where: { salesShipmentId: shipmentIds } });
      if (salesItemIds.length) await SalesShipmentItem.destroy({ where: { salesOrderItemId: salesItemIds } });
      if (shipmentIds.length) await SalesShipment.destroy({ where: { id: shipmentIds } });
      await SalesOrderItem.destroy({ where: { salesOrderId: salesOrderIds } });
      await SalesOrder.destroy({ where: { id: salesOrderIds } });
    }
    const purchaseOrderIds = user ? (await PurchaseOrder.findAll({ where: { createdBy: user.id }, attributes: ['id'] })).map((row) => row.id) : purchaseOrderId ? [purchaseOrderId] : [];
    if (purchaseOrderIds.length) {
      const receiptIds = (await GoodsReceipt.findAll({ where: { purchaseOrderId: purchaseOrderIds }, attributes: ['id'] })).map((row) => row.id);
      if (receiptIds.length) await GoodsReceiptItem.destroy({ where: { goodsReceiptId: receiptIds } });
      await GoodsReceipt.destroy({ where: { purchaseOrderId: purchaseOrderIds } });
      await PurchaseOrderItem.destroy({ where: { purchaseOrderId: purchaseOrderIds } });
      await PurchaseOrder.destroy({ where: { id: purchaseOrderIds } });
    }
    const inventoryIds = product && warehouse ? (await Inventory.findAll({ where: { productId: product.id, warehouseId: warehouse.id }, attributes: ['id'] })).map((row) => row.id) : [];
    if (inventoryIds.length) await StockMovement.destroy({ where: { inventoryId: inventoryIds } });
    if (inventoryIds.length) await Inventory.destroy({ where: { id: inventoryIds } });
    if (user) await sequelize.query('DELETE FROM `audit_logs` WHERE `user_id` = :userId', { replacements: { userId: user.id } });
    const eventIds = [...salesOrderIds, ...purchaseOrderIds, ...inventoryIds];
    if (eventIds.length) await OutboxEvent.destroy({ where: { aggregateId: eventIds } });
    if (product) await Product.destroy({ where: { id: product.id } });
    if (customer) await Customer.destroy({ where: { id: customer.id } });
    if (supplier) await Supplier.destroy({ where: { id: supplier.id } });
    if (warehouse && secondWarehouse) await Warehouse.destroy({ where: { id: [warehouse.id, secondWarehouse.id] } });
    if (category) await Category.destroy({ where: { id: category.id } });
    if (user) await User.destroy({ where: { id: user.id } });
  });

  afterAll(async () => { if (enabled) await sequelize.close(); });

  integrationDescribe('reservation transaction behavior', () => {
    it('creates draft orders with exact backend totals and without reserving stock', async () => {
      const order = await SalesOrder.findByPk(salesOrderId);
      const item = await SalesOrderItem.findByPk(salesOrderItemId);
      expect(order).toMatchObject({ status: SalesOrderStatus.Draft, subtotal: '12.50', totalAmount: '12.50' });
      expect(item).toMatchObject({ orderedQuantity: 10, reservedQuantity: 0, fulfilledQuantity: 0, unitPrice: '1.25', lineTotal: '12.50' });
      expect(await Inventory.findByPk(inventoryId)).toMatchObject({ quantity: 20, reservedQuantity: 0 });
    });

    it('rejects missing product references without creating an order', async () => {
      await expect(createSalesOrder({
        customerId: customer.id,
        warehouseId: warehouse.id,
        items: [{ productId: randomUUID(), orderedQuantity: 1, unitPrice: '1.00' }],
      }, user.id)).rejects.toMatchObject({ statusCode: 404 });
      expect(await SalesOrder.count({ where: { createdBy: user.id } })).toBe(1);
    });

    it('reserves stock on confirmation and releases it on cancellation without changing physical quantity', async () => {
      await confirmSalesOrder(salesOrderId, user.id);
      let inventory = await Inventory.findByPk(inventoryId);
      expect(inventory).toMatchObject({ quantity: 20, reservedQuantity: 10 });
      await expect(confirmSalesOrder(salesOrderId, user.id)).rejects.toMatchObject({ statusCode: 409 });
      await product.update({ isActive: false });
      await warehouse.update({ isActive: false });
      await cancelSalesOrder(salesOrderId);
      inventory = await Inventory.findByPk(inventoryId);
      expect(inventory).toMatchObject({ quantity: 20, reservedQuantity: 0 });
      expect((await SalesOrder.findByPk(salesOrderId))?.status).toBe(SalesOrderStatus.Cancelled);
    });

    it('prevents concurrent confirmations from reserving beyond available stock', async () => {
      const other = await makeOrder(13);
      const results = await Promise.allSettled([
        confirmSalesOrder(salesOrderId, user.id),
        confirmSalesOrder(other.id, user.id),
      ]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
      const inventory = await Inventory.findByPk(inventoryId);
      expect(inventory!.reservedQuantity).toBeLessThanOrEqual(inventory!.quantity);
    });

    it('ships partially and in multiple idempotent-safe transactions with stock-out history', async () => {
      await confirmSalesOrder(salesOrderId, user.id);
      const partial = { items: [{ salesOrderItemId, shippedQuantity: 4 }] };
      const first = await fulfillSalesOrder(salesOrderId, partial, user.id, `ship-first-${suffix}`);
      const retry = await fulfillSalesOrder(salesOrderId, partial, user.id, `ship-first-${suffix}`);
      expect(first.id).toBe(retry.id);
      await expect(fulfillSalesOrder(salesOrderId, { items: [{ salesOrderItemId, shippedQuantity: 7 }] }, user.id, `ship-over-${suffix}`))
        .rejects.toMatchObject({ statusCode: 409 });
      await fulfillSalesOrder(salesOrderId, { items: [{ salesOrderItemId, shippedQuantity: 6 }] }, user.id, `ship-last-${suffix}`);
      const inventory = await Inventory.findByPk(inventoryId);
      expect(inventory).toMatchObject({ quantity: 10, reservedQuantity: 0 });
      expect((await SalesOrder.findByPk(salesOrderId))?.status).toBe(SalesOrderStatus.Fulfilled);
      expect(await StockMovement.count({ where: { inventoryId, movementType: 'STOCK_OUT' } })).toBe(2);
      expect(await SalesShipment.count({ where: { salesOrderId } })).toBe(2);
    });

    it('serializes concurrent fulfilment and rejects aggregate over-fulfilment', async () => {
      await confirmSalesOrder(salesOrderId, user.id);
      const results = await Promise.allSettled([
        fulfillSalesOrder(salesOrderId, { items: [{ salesOrderItemId, shippedQuantity: 7 }] }, user.id, `parallel-a-${suffix}`),
        fulfillSalesOrder(salesOrderId, { items: [{ salesOrderItemId, shippedQuantity: 5 }] }, user.id, `parallel-b-${suffix}`),
      ]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
      const item = await SalesOrderItem.findByPk(salesOrderItemId);
      const inventory = await Inventory.findByPk(inventoryId);
      expect(item!.fulfilledQuantity).toBeGreaterThan(0);
      expect(item!.fulfilledQuantity).toBeLessThanOrEqual(10);
      expect(inventory!.quantity).toBe(20 - item!.fulfilledQuantity);
      expect(inventory!.reservedQuantity).toBe(10 - item!.fulfilledQuantity);
      expect(await SalesShipment.count({ where: { salesOrderId } })).toBe(1);
    });

    it('rejects manual stock operations that would consume reserved units', async () => {
      await confirmSalesOrder(salesOrderId, user.id);
      await expect(stockOut({ inventoryId, quantity: 11 }, user.id)).rejects.toMatchObject({ statusCode: 409 });
      await expect(adjustStock({ inventoryId, newQuantity: 9, reason: 'count' }, user.id)).rejects.toMatchObject({ statusCode: 409 });
      await expect(transferStock({ productId: product.id, sourceWarehouseId: warehouse.id, destinationWarehouseId: secondWarehouse.id, quantity: 11 }, user.id))
        .rejects.toMatchObject({ statusCode: 409 });
      expect((await Inventory.findByPk(inventoryId))?.reservedQuantity).toBe(10);
    });

    it('rolls back shipment rows, item fulfilment, reservations, stock and movement if movement creation fails', async () => {
      await confirmSalesOrder(salesOrderId, user.id);
      const createMovement = jest.spyOn(StockMovement, 'create').mockRejectedValueOnce(new Error('injected stock history failure'));
      await expect(fulfillSalesOrder(salesOrderId, { items: [{ salesOrderItemId, shippedQuantity: 3 }] }, user.id, `rollback-${suffix}`))
        .rejects.toThrow('injected stock history failure');
      createMovement.mockRestore();
      expect(await SalesShipment.count({ where: { salesOrderId } })).toBe(0);
      expect((await SalesOrderItem.findByPk(salesOrderItemId))?.fulfilledQuantity).toBe(0);
      expect(await Inventory.findByPk(inventoryId)).toMatchObject({ quantity: 20, reservedQuantity: 10 });
      expect(await StockMovement.count({ where: { inventoryId, movementType: 'STOCK_OUT' } })).toBe(0);
    });

    it('keeps reservations intact when purchase order receiving adds physical stock', async () => {
      await confirmSalesOrder(salesOrderId, user.id);
      const po = await createPurchaseOrder({
        supplierId: supplier.id,
        warehouseId: warehouse.id,
        items: [{ productId: product.id, orderedQuantity: 3, unitPrice: '1.00' }],
      }, user.id);
      purchaseOrderId = po.id;
      await approvePurchaseOrder(po.id, user.id);
      await receivePurchaseOrder(po.id, { items: [{ purchaseOrderItemId: po.items![0].id, receivedQuantity: 3 }] }, user.id, `po-receipt-${suffix}`);
      expect(await Inventory.findByPk(inventoryId)).toMatchObject({ quantity: 23, reservedQuantity: 10 });
    });
  });
});
