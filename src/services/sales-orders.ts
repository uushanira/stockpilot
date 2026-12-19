import { createHash, randomUUID } from 'node:crypto';
import { col, fn, Includeable, Op, Transaction, UniqueConstraintError, where as sqlWhere, WhereOptions } from 'sequelize';
import { sequelize } from '../config/database';
import { recordAuditLog, recordOutboxEvent } from './outbox';
import {
  Customer, Inventory, Product, SalesOrder, SalesOrderItem, SalesOrderStatus,
  SalesShipment, SalesShipmentItem, User, Warehouse,
} from '../models';
import {
  lockInventoryForReservationWithinTransaction,
  releaseLockedInventoryReservationWithinTransaction,
  reserveLockedInventoryWithinTransaction,
  stockOutReservedWithinTransaction,
} from './inventory';
import { calculateLineTotal, sumDecimalAmounts } from './money';
import {
  CreateSalesOrderInput, CreateSalesShipmentInput, SalesOrderListQuery,
  SalesShipmentListQuery, UpdateSalesOrderInput,
} from '../validators/sales-orders';

const MAX_QUANTITY = 2_147_483_647;

const runTransactionWithDeadlockRetry = async <T>(callback: (transaction: Transaction) => Promise<T>): Promise<T> => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await sequelize.transaction(callback);
    } catch (error) {
      const databaseError = error as { code?: string; errno?: number; original?: { code?: string; errno?: number }; parent?: { code?: string; errno?: number } };
      const code = databaseError.original?.code ?? databaseError.parent?.code ?? databaseError.code;
      const errno = databaseError.original?.errno ?? databaseError.parent?.errno ?? databaseError.errno;
      const retryable = code === 'ER_LOCK_DEADLOCK' || code === 'ER_LOCK_WAIT_TIMEOUT' || code === '40001' || errno === 1213 || errno === 1205;
      if (!retryable || attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
};
const orderIncludes: Includeable[] = [
  { model: Customer, as: 'customer', attributes: ['id', 'code', 'name', 'companyName', 'email'] },
  { model: Warehouse, as: 'warehouse', attributes: ['id', 'code', 'name', 'city', 'country'] },
  { model: SalesOrderItem, as: 'items', include: [{ model: Product, as: 'product', attributes: ['id', 'sku', 'name'] }] },
];
const shipmentIncludes: Includeable[] = [
  {
    model: SalesOrder,
    as: 'salesOrder',
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'code', 'name'] },
      { model: Warehouse, as: 'warehouse', attributes: ['id', 'code', 'name'] },
    ],
  },
  { model: User, as: 'shipper', attributes: ['id', 'name', 'email'] },
  { model: SalesShipmentItem, as: 'items', include: [{ model: SalesOrderItem, as: 'salesOrderItem', include: [{ model: Product, as: 'product', attributes: ['id', 'sku', 'name'] }] }] },
];

export class SalesOrderError extends Error {
  constructor(public readonly statusCode: number, message: string) { super(message); this.name = 'SalesOrderError'; }
}

const publicItem = (item: SalesOrderItem) => ({
  id: item.id,
  salesOrderId: item.salesOrderId,
  productId: item.productId,
  orderedQuantity: item.orderedQuantity,
  reservedQuantity: item.reservedQuantity,
  fulfilledQuantity: item.fulfilledQuantity,
  unitPrice: String(item.unitPrice),
  lineTotal: String(item.lineTotal),
  product: item.product ? { id: item.product.id, sku: item.product.sku, name: item.product.name } : undefined,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

const publicOrder = (order: SalesOrder) => ({
  id: order.id,
  orderNumber: order.orderNumber,
  customerId: order.customerId,
  warehouseId: order.warehouseId,
  orderDate: order.orderDate,
  expectedDeliveryDate: order.expectedDeliveryDate,
  status: order.status,
  subtotal: String(order.subtotal),
  totalAmount: String(order.totalAmount),
  notes: order.notes,
  createdBy: order.createdBy,
  confirmedBy: order.confirmedBy,
  confirmedAt: order.confirmedAt,
  customer: order.customer ? { id: order.customer.id, code: order.customer.code, name: order.customer.name, companyName: order.customer.companyName, email: order.customer.email } : undefined,
  warehouse: order.warehouse ? { id: order.warehouse.id, code: order.warehouse.code, name: order.warehouse.name, city: order.warehouse.city, country: order.warehouse.country } : undefined,
  items: order.items?.map(publicItem),
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
});

const publicShipmentItem = (item: SalesShipmentItem) => ({
  id: item.id,
  salesShipmentId: item.salesShipmentId,
  salesOrderItemId: item.salesOrderItemId,
  shippedQuantity: item.shippedQuantity,
  salesOrderItem: item.salesOrderItem ? {
    id: item.salesOrderItem.id,
    productId: item.salesOrderItem.productId,
    orderedQuantity: item.salesOrderItem.orderedQuantity,
    reservedQuantity: item.salesOrderItem.reservedQuantity,
    fulfilledQuantity: item.salesOrderItem.fulfilledQuantity,
    product: item.salesOrderItem.product ? { id: item.salesOrderItem.product.id, sku: item.salesOrderItem.product.sku, name: item.salesOrderItem.product.name } : undefined,
  } : undefined,
  createdAt: item.createdAt,
});

const publicShipment = (shipment: SalesShipment) => ({
  id: shipment.id,
  shipmentNumber: shipment.shipmentNumber,
  salesOrderId: shipment.salesOrderId,
  shippedDate: shipment.shippedDate,
  shippedBy: shipment.shippedBy,
  notes: shipment.notes,
  salesOrder: shipment.salesOrder ? publicOrder(shipment.salesOrder) : undefined,
  shipper: shipment.shipper ? { id: shipment.shipper.id, name: shipment.shipper.name, email: shipment.shipper.email } : undefined,
  items: shipment.items?.map(publicShipmentItem),
  createdAt: shipment.createdAt,
  updatedAt: shipment.updatedAt,
});

interface CalculatedItem { productId: string; orderedQuantity: number; unitPrice: string; lineTotal: string }
const calculateItems = (items: CreateSalesOrderInput['items']): { items: CalculatedItem[]; subtotal: string } => {
  try {
    const lines = items.map((item) => {
      if (!Number.isInteger(item.orderedQuantity) || item.orderedQuantity < 1 || item.orderedQuantity > MAX_QUANTITY) {
        throw new SalesOrderError(400, 'Ordered quantity must be a positive integer');
      }
      return { ...item, lineTotal: calculateLineTotal(item.unitPrice, item.orderedQuantity) };
    });
    return { items: lines, subtotal: sumDecimalAmounts(lines.map((item) => item.lineTotal)) };
  } catch (error) {
    if (error instanceof RangeError) throw new SalesOrderError(400, error.message);
    throw error;
  }
};

const makeOrderNumber = () => `SO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID()}`;
const makeShipmentNumber = () => `SHP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID()}`;

const findOrder = async (id: string, transaction?: Transaction) => {
  const order = await SalesOrder.findByPk(id, { include: orderIncludes, transaction });
  if (!order) throw new SalesOrderError(404, 'Sales order not found');
  return order;
};

const assertActiveReferences = async (customerId: string, warehouseId: string, productIds: string[], transaction: Transaction) => {
  for (const productId of [...new Set(productIds)].sort()) {
    const product = await Product.findByPk(productId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!product) throw new SalesOrderError(404, 'Product not found');
    if (!product.isActive) throw new SalesOrderError(409, `Product ${product.sku} is inactive`);
  }
  const customer = await Customer.findByPk(customerId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!customer) throw new SalesOrderError(404, 'Customer not found');
  if (!customer.isActive) throw new SalesOrderError(409, 'Customer is inactive');
  const warehouse = await Warehouse.findByPk(warehouseId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!warehouse) throw new SalesOrderError(404, 'Warehouse not found');
  if (!warehouse.isActive) throw new SalesOrderError(409, 'Warehouse is inactive');
};

const lockProductsAndWarehouse = async (productIds: string[], warehouseId: string, transaction: Transaction, requireActive = true) => {
  for (const productId of [...new Set(productIds)].sort()) {
    const product = await Product.findByPk(productId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!product) throw new SalesOrderError(404, 'Product not found');
    if (requireActive && !product.isActive) throw new SalesOrderError(409, `Product ${product.sku} is inactive`);
  }
  const warehouse = await Warehouse.findByPk(warehouseId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!warehouse) throw new SalesOrderError(404, 'Warehouse not found');
  if (requireActive && !warehouse.isActive) throw new SalesOrderError(409, 'Warehouse is inactive');
};

const lockOrderItems = async (orderId: string, transaction: Transaction) => SalesOrderItem.findAll({
  where: { salesOrderId: orderId },
  order: [['productId', 'ASC'], ['id', 'ASC']],
  transaction,
  lock: transaction.LOCK.UPDATE,
});

export const createSalesOrder = async (input: CreateSalesOrderInput, createdBy: string) => {
  const calculated = calculateItems(input.items);
  try {
    const order = await sequelize.transaction(async (transaction) => {
      await assertActiveReferences(input.customerId, input.warehouseId, calculated.items.map((item) => item.productId), transaction);
      const created = await SalesOrder.create({
        orderNumber: makeOrderNumber(), customerId: input.customerId, warehouseId: input.warehouseId,
        orderDate: input.orderDate ?? new Date(), expectedDeliveryDate: input.expectedDeliveryDate ?? null,
        status: SalesOrderStatus.Draft, subtotal: calculated.subtotal, totalAmount: calculated.subtotal,
        notes: input.notes ?? null, createdBy, confirmedBy: null, confirmedAt: null,
      }, { transaction });
      await SalesOrderItem.bulkCreate(calculated.items.map((item) => ({
        salesOrderId: created.id, productId: item.productId, orderedQuantity: item.orderedQuantity,
        reservedQuantity: 0, fulfilledQuantity: 0, unitPrice: item.unitPrice, lineTotal: item.lineTotal,
      })), { transaction });
      await recordAuditLog({ userId: createdBy, action: 'CREATE', entityType: 'sales_order', entityId: created.id, newValues: { orderNumber: created.orderNumber, customerId: created.customerId, warehouseId: created.warehouseId, status: created.status, totalAmount: created.totalAmount } }, transaction);
      await recordOutboxEvent('SALES_ORDER_CHANGED', 'sales_order', created.id, { orderId: created.id }, transaction);
      return findOrder(created.id, transaction);
    });
    return publicOrder(order);
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new SalesOrderError(409, 'Sales order number or order item conflicts with an existing record');
    throw error;
  }
};

export const listSalesOrders = async (query: SalesOrderListQuery) => {
  const filters: WhereOptions[] = [];
  if (query.customerId) filters.push({ customerId: query.customerId });
  if (query.warehouseId) filters.push({ warehouseId: query.warehouseId });
  if (query.status) filters.push({ status: query.status });
  if (query.dateFrom || query.dateTo) {
    const range: Record<PropertyKey, Date> = {};
    if (query.dateFrom) range[Op.gte] = query.dateFrom;
    if (query.dateTo) range[Op.lte] = query.dateTo;
    filters.push({ orderDate: range });
  }
  if (query.search) {
    const value = query.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
    filters.push(sqlWhere(fn('LOWER', col('order_number')), { [Op.like]: `%${value}%` }));
  }
  const result = await SalesOrder.findAndCountAll({
    where: filters.length ? { [Op.and]: filters } : {},
    include: orderIncludes.slice(0, 2), distinct: true,
    order: [['orderDate', 'DESC'], ['id', 'ASC']], limit: query.pageSize, offset: (query.page - 1) * query.pageSize,
  });
  return { salesOrders: result.rows.map(publicOrder), pagination: { page: query.page, pageSize: query.pageSize, total: result.count, totalPages: Math.ceil(result.count / query.pageSize) } };
};

export const getSalesOrder = async (id: string) => publicOrder(await findOrder(id));

export const updateSalesOrder = async (id: string, input: UpdateSalesOrderInput) => {
  const calculated = input.items ? calculateItems(input.items) : undefined;
  return sequelize.transaction(async (transaction) => {
    const order = await SalesOrder.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!order) throw new SalesOrderError(404, 'Sales order not found');
    if (order.status !== SalesOrderStatus.Draft) throw new SalesOrderError(409, 'Only draft sales orders can be edited');
    const previousValues = { customerId: order.customerId, warehouseId: order.warehouseId, orderDate: order.orderDate, expectedDeliveryDate: order.expectedDeliveryDate, notes: order.notes, subtotal: order.subtotal, totalAmount: order.totalAmount };
    const customerId = input.customerId ?? order.customerId;
    const warehouseId = input.warehouseId ?? order.warehouseId;
    const existing = calculated ? [] : await lockOrderItems(id, transaction);
    await assertActiveReferences(customerId, warehouseId, calculated?.items.map((item) => item.productId) ?? existing.map((item) => item.productId), transaction);
    const values: Record<string, unknown> = {};
    if (input.customerId) values.customerId = input.customerId;
    if (input.warehouseId) values.warehouseId = input.warehouseId;
    if (input.orderDate) values.orderDate = input.orderDate;
    if (input.expectedDeliveryDate !== undefined) values.expectedDeliveryDate = input.expectedDeliveryDate;
    if (input.notes !== undefined) values.notes = input.notes;
    if (calculated) {
      await SalesOrderItem.destroy({ where: { salesOrderId: id }, transaction });
      await SalesOrderItem.bulkCreate(calculated.items.map((item) => ({
        salesOrderId: id, productId: item.productId, orderedQuantity: item.orderedQuantity,
        reservedQuantity: 0, fulfilledQuantity: 0, unitPrice: item.unitPrice, lineTotal: item.lineTotal,
      })), { transaction });
      values.subtotal = calculated.subtotal;
      values.totalAmount = calculated.subtotal;
    }
    await order.update(values, { transaction });
    await recordAuditLog({ action: 'UPDATE', entityType: 'sales_order', entityId: order.id, previousValues, newValues: values }, transaction);
    await recordOutboxEvent('SALES_ORDER_CHANGED', 'sales_order', order.id, { orderId: order.id }, transaction);
    return publicOrder(await findOrder(id, transaction));
  });
};

export const confirmSalesOrder = async (id: string, confirmedBy: string) => runTransactionWithDeadlockRetry(async (transaction) => {
  const order = await SalesOrder.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!order) throw new SalesOrderError(404, 'Sales order not found');
  if (order.status !== SalesOrderStatus.Draft) throw new SalesOrderError(409, 'Only draft sales orders can be confirmed');
  const items = await lockOrderItems(id, transaction);
  await lockProductsAndWarehouse(items.map((item) => item.productId), order.warehouseId, transaction);
  const inventories = new Map<string, Inventory>();
  for (const item of items) {
    const inventory = await lockInventoryForReservationWithinTransaction(item.productId, order.warehouseId, transaction);
    inventories.set(item.id, inventory);
  }
  for (const item of items) {
    const inventory = inventories.get(item.id)!;
    await reserveLockedInventoryWithinTransaction(inventory, item.orderedQuantity, transaction);
    await item.update({ reservedQuantity: item.orderedQuantity }, { transaction });
  }
  await order.update({ status: SalesOrderStatus.Confirmed, confirmedBy, confirmedAt: new Date() }, { transaction });
  await recordAuditLog({ userId: confirmedBy, action: 'CONFIRM', entityType: 'sales_order', entityId: order.id, previousValues: { status: SalesOrderStatus.Draft }, newValues: { status: SalesOrderStatus.Confirmed } }, transaction);
  await recordOutboxEvent('SALES_ORDER_CHANGED', 'sales_order', order.id, { orderId: order.id }, transaction);
  return publicOrder(await findOrder(id, transaction));
});

export const cancelSalesOrder = async (id: string) => runTransactionWithDeadlockRetry(async (transaction) => {
  const order = await SalesOrder.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!order) throw new SalesOrderError(404, 'Sales order not found');
  if (![SalesOrderStatus.Draft, SalesOrderStatus.Confirmed].includes(order.status)) {
    throw new SalesOrderError(409, 'Only draft or confirmed sales orders can be cancelled');
  }
  const items = await lockOrderItems(id, transaction);
  if (items.some((item) => item.fulfilledQuantity > 0)) throw new SalesOrderError(409, 'A sales order with dispatched goods cannot be cancelled');
  if (order.status === SalesOrderStatus.Confirmed) {
    // A deactivated product or warehouse must not strand a confirmed reservation.
    await lockProductsAndWarehouse(items.map((item) => item.productId), order.warehouseId, transaction, false);
    const inventories = new Map<string, Inventory>();
    for (const item of items) inventories.set(item.id, await lockInventoryForReservationWithinTransaction(item.productId, order.warehouseId, transaction));
    for (const item of items) {
      const quantity = item.reservedQuantity - item.fulfilledQuantity;
      if (quantity > 0) await releaseLockedInventoryReservationWithinTransaction(inventories.get(item.id)!, quantity, transaction);
    }
  }
  const previousStatus = order.status;
  await order.update({ status: SalesOrderStatus.Cancelled }, { transaction });
  await recordAuditLog({ action: 'CANCEL', entityType: 'sales_order', entityId: order.id, previousValues: { status: previousStatus }, newValues: { status: SalesOrderStatus.Cancelled } }, transaction);
  await recordOutboxEvent('SALES_ORDER_CHANGED', 'sales_order', order.id, { orderId: order.id }, transaction);
  return publicOrder(await findOrder(id, transaction));
});

const shipmentHash = (orderId: string, input: CreateSalesShipmentInput) => createHash('sha256').update(JSON.stringify({
  orderId,
  shippedDate: input.shippedDate?.toISOString() ?? null,
  notes: input.notes ?? null,
  items: [...input.items].sort((a, b) => a.salesOrderItemId.localeCompare(b.salesOrderItemId)),
})).digest('hex');

const findShipmentByKey = (key: string, transaction?: Transaction) => SalesShipment.findOne({
  where: { idempotencyKey: key }, transaction,
  ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}),
});
const findShipment = async (id: string, transaction?: Transaction) => {
  const shipment = await SalesShipment.findByPk(id, { include: shipmentIncludes, transaction });
  if (!shipment) throw new SalesOrderError(404, 'Sales shipment not found');
  return shipment;
};

export const fulfillSalesOrder = async (orderId: string, input: CreateSalesShipmentInput, shippedBy: string, idempotencyKey: string) => {
  const requestHash = shipmentHash(orderId, input);
  const replay = await findShipmentByKey(idempotencyKey);
  if (replay) {
    if (replay.requestHash !== requestHash) throw new SalesOrderError(409, 'Idempotency-Key was already used for a different shipment request');
    return publicShipment(await findShipment(replay.id));
  }
  try {
    const shipment = await runTransactionWithDeadlockRetry(async (transaction) => {
      const order = await SalesOrder.findByPk(orderId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!order) throw new SalesOrderError(404, 'Sales order not found');
      const prior = await findShipmentByKey(idempotencyKey, transaction);
      if (prior) {
        if (prior.requestHash !== requestHash) throw new SalesOrderError(409, 'Idempotency-Key was already used for a different shipment request');
        return findShipment(prior.id, transaction);
      }
      if (![SalesOrderStatus.Confirmed, SalesOrderStatus.PartiallyFulfilled].includes(order.status)) {
        throw new SalesOrderError(409, 'Goods can only be shipped for confirmed or partially fulfilled orders');
      }
      const orderItems = await lockOrderItems(orderId, transaction);
      const itemsById = new Map(orderItems.map((item) => [item.id, item]));
      const requested = [...input.items].sort((a, b) => a.salesOrderItemId.localeCompare(b.salesOrderItemId));
      const selected: Array<{ item: SalesOrderItem; quantity: number }> = [];
      for (const line of requested) {
        const item = itemsById.get(line.salesOrderItemId);
        if (!item) throw new SalesOrderError(400, 'A shipment item does not belong to this sales order');
        if (!Number.isInteger(line.shippedQuantity) || line.shippedQuantity < 1) throw new SalesOrderError(400, 'Shipped quantities must be positive integers');
        if (line.shippedQuantity > item.reservedQuantity - item.fulfilledQuantity) {
          throw new SalesOrderError(409, `Shipped quantity exceeds the outstanding reservation for sales order item ${item.id}`);
        }
        selected.push({ item, quantity: line.shippedQuantity });
      }
      await lockProductsAndWarehouse(selected.map(({ item }) => item.productId), order.warehouseId, transaction);
      const inventories = new Map<string, Inventory>();
      for (const { item } of selected) inventories.set(item.id, await lockInventoryForReservationWithinTransaction(item.productId, order.warehouseId, transaction));

      const created = await SalesShipment.create({
        shipmentNumber: makeShipmentNumber(), salesOrderId: orderId,
        shippedDate: input.shippedDate ?? new Date(), shippedBy,
        notes: input.notes ?? null, idempotencyKey, requestHash,
      }, { transaction });
      await recordAuditLog({ userId: shippedBy, action: 'POST_SHIPMENT', entityType: 'sales_shipment', entityId: created.id, newValues: { shipmentNumber: created.shipmentNumber, salesOrderId: orderId, shippedDate: created.shippedDate, itemCount: selected.length } }, transaction);
      selected.sort((a, b) => a.item.productId.localeCompare(b.item.productId));
      for (const { item, quantity } of selected) {
        await SalesShipmentItem.create({ salesShipmentId: created.id, salesOrderItemId: item.id, shippedQuantity: quantity }, { transaction });
        await stockOutReservedWithinTransaction({
          inventoryId: inventories.get(item.id)!.id,
          quantity,
          referenceNumber: created.shipmentNumber,
          notes: `Sales shipment ${created.shipmentNumber}`,
        }, shippedBy, transaction);
        await item.update({ fulfilledQuantity: item.fulfilledQuantity + quantity }, { transaction });
      }
      const fulfilled = orderItems.every((item) => item.fulfilledQuantity >= item.orderedQuantity);
      const previousStatus = order.status;
      await order.update({ status: fulfilled ? SalesOrderStatus.Fulfilled : SalesOrderStatus.PartiallyFulfilled }, { transaction });
      await recordAuditLog({ userId: shippedBy, action: 'FULFILL', entityType: 'sales_order', entityId: order.id, previousValues: { status: previousStatus }, newValues: { status: order.status, shipmentId: created.id } }, transaction);
      await recordOutboxEvent('SALES_ORDER_CHANGED', 'sales_order', order.id, { orderId: order.id, shipmentId: created.id }, transaction);
      return findShipment(created.id, transaction);
    });
    return publicShipment(shipment);
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      const existing = await findShipmentByKey(idempotencyKey);
      if (existing) {
        if (existing.requestHash !== requestHash) throw new SalesOrderError(409, 'Idempotency-Key was already used for a different shipment request');
        return publicShipment(await findShipment(existing.id));
      }
      throw new SalesOrderError(409, 'Shipment number or idempotency key conflicts with an existing shipment');
    }
    throw error;
  }
};

const pagination = (query: SalesShipmentListQuery, total: number) => ({ page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize) });

export const listSalesOrderShipments = async (orderId: string, query: SalesShipmentListQuery) => {
  const order = await SalesOrder.findByPk(orderId);
  if (!order) throw new SalesOrderError(404, 'Sales order not found');
  if ((query.customerId && query.customerId !== order.customerId) || (query.warehouseId && query.warehouseId !== order.warehouseId)) {
    return { salesShipments: [], pagination: pagination(query, 0) };
  }
  return queryShipments({ ...query, salesOrderId: orderId });
};

const queryShipments = async (query: SalesShipmentListQuery) => {
  const filters: WhereOptions[] = [];
  if (query.salesOrderId) filters.push({ salesOrderId: query.salesOrderId });
  if (query.dateFrom || query.dateTo) {
    const range: Record<PropertyKey, Date> = {};
    if (query.dateFrom) range[Op.gte] = query.dateFrom;
    if (query.dateTo) range[Op.lte] = query.dateTo;
    filters.push({ shippedDate: range });
  }
  if (query.search) {
    const value = query.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
    filters.push(sqlWhere(fn('LOWER', col('shipment_number')), { [Op.like]: `%${value}%` }));
  }
  const salesOrderInclude = {
    model: SalesOrder, as: 'salesOrder',
    where: {
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
    },
    required: Boolean(query.customerId || query.warehouseId),
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'code', 'name'] },
      { model: Warehouse, as: 'warehouse', attributes: ['id', 'code', 'name'] },
    ],
  };
  const result = await SalesShipment.findAndCountAll({
    where: filters.length ? { [Op.and]: filters } : {},
    include: [salesOrderInclude, shipmentIncludes[1], shipmentIncludes[2]], distinct: true,
    order: [['shippedDate', 'DESC'], ['id', 'ASC']], limit: query.pageSize, offset: (query.page - 1) * query.pageSize,
  });
  return { salesShipments: result.rows.map(publicShipment), pagination: pagination(query, result.count) };
};

export const listSalesShipments = queryShipments;
export const getSalesShipment = async (id: string) => publicShipment(await findShipment(id));
