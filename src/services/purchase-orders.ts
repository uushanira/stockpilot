import { createHash, randomUUID } from 'node:crypto';
import {
  col,
  fn,
  Includeable,
  Op,
  Transaction,
  UniqueConstraintError,
  where as sqlWhere,
  WhereOptions,
} from 'sequelize';
import { sequelize } from '../config/database';
import { recordAuditLog, recordOutboxEvent } from './outbox';
import {
  GoodsReceipt,
  GoodsReceiptItem,
  Product,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderStatus,
  Supplier,
  User,
  Warehouse,
} from '../models';
import {
  CreateGoodsReceiptInput,
  CreatePurchaseOrderInput,
  GoodsReceiptListQuery,
  PurchaseOrderListQuery,
  UpdatePurchaseOrderInput,
} from '../validators/purchase-orders';
import {
  ensureInventoryForStockInWithinTransaction,
  stockInWithinTransaction,
} from './inventory';
import { calculateLineTotal, centsToDecimal, decimalToCents, sumDecimalAmounts } from './money';

const MAX_QUANTITY = 2_147_483_647;
const MAX_DECIMAL_CENTS = 999_999_999_999_999n;

const orderAssociations: Includeable[] = [
  { model: Supplier, as: 'supplier', attributes: ['id', 'code', 'name', 'companyName', 'email'] },
  { model: Warehouse, as: 'warehouse', attributes: ['id', 'code', 'name', 'city', 'country'] },
  {
    model: PurchaseOrderItem,
    as: 'items',
    include: [{ model: Product, as: 'product', attributes: ['id', 'sku', 'name'] }],
  },
];

const receiptAssociations: Includeable[] = [
  {
    model: PurchaseOrder,
    as: 'purchaseOrder',
    include: [
      { model: Supplier, as: 'supplier', attributes: ['id', 'code', 'name'] },
      { model: Warehouse, as: 'warehouse', attributes: ['id', 'code', 'name'] },
    ],
  },
  { model: User, as: 'receiver', attributes: ['id', 'name', 'email'] },
  {
    model: GoodsReceiptItem,
    as: 'items',
    include: [{
      model: PurchaseOrderItem,
      as: 'purchaseOrderItem',
      include: [{ model: Product, as: 'product', attributes: ['id', 'sku', 'name'] }],
    }],
  },
];

export class PurchaseOrderError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
    this.name = 'PurchaseOrderError';
  }
}

const publicOrderItem = (item: PurchaseOrderItem) => ({
  id: item.id,
  purchaseOrderId: item.purchaseOrderId,
  productId: item.productId,
  orderedQuantity: item.orderedQuantity,
  receivedQuantity: item.receivedQuantity,
  unitPrice: String(item.unitPrice),
  lineTotal: String(item.lineTotal),
  product: item.product ? { id: item.product.id, sku: item.product.sku, name: item.product.name } : undefined,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

const publicPurchaseOrder = (order: PurchaseOrder) => ({
  id: order.id,
  orderNumber: order.orderNumber,
  supplierId: order.supplierId,
  warehouseId: order.warehouseId,
  orderDate: order.orderDate,
  expectedDeliveryDate: order.expectedDeliveryDate,
  status: order.status,
  subtotal: String(order.subtotal),
  totalAmount: String(order.totalAmount),
  notes: order.notes,
  createdBy: order.createdBy,
  approvedBy: order.approvedBy,
  approvedAt: order.approvedAt,
  supplier: order.supplier ? {
    id: order.supplier.id, code: order.supplier.code, name: order.supplier.name,
    companyName: order.supplier.companyName, email: order.supplier.email,
  } : undefined,
  warehouse: order.warehouse ? {
    id: order.warehouse.id, code: order.warehouse.code, name: order.warehouse.name,
    city: order.warehouse.city, country: order.warehouse.country,
  } : undefined,
  items: order.items?.map(publicOrderItem),
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
});

const publicReceiptItem = (item: GoodsReceiptItem) => ({
  id: item.id,
  goodsReceiptId: item.goodsReceiptId,
  purchaseOrderItemId: item.purchaseOrderItemId,
  receivedQuantity: item.receivedQuantity,
  purchaseOrderItem: item.purchaseOrderItem ? {
    id: item.purchaseOrderItem.id,
    productId: item.purchaseOrderItem.productId,
    orderedQuantity: item.purchaseOrderItem.orderedQuantity,
    receivedQuantity: item.purchaseOrderItem.receivedQuantity,
    product: item.purchaseOrderItem.product ? {
      id: item.purchaseOrderItem.product.id,
      sku: item.purchaseOrderItem.product.sku,
      name: item.purchaseOrderItem.product.name,
    } : undefined,
  } : undefined,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

const publicReceipt = (receipt: GoodsReceipt) => ({
  id: receipt.id,
  receiptNumber: receipt.receiptNumber,
  purchaseOrderId: receipt.purchaseOrderId,
  receivedDate: receipt.receivedDate,
  receivedBy: receipt.receivedBy,
  notes: receipt.notes,
  purchaseOrder: receipt.purchaseOrder ? publicPurchaseOrder(receipt.purchaseOrder) : undefined,
  receiver: receipt.receiver ? {
    id: receipt.receiver.id, name: receipt.receiver.name, email: receipt.receiver.email,
  } : undefined,
  items: receipt.items?.map(publicReceiptItem),
  createdAt: receipt.createdAt,
  updatedAt: receipt.updatedAt,
});

interface CalculatedOrderItem {
  productId: string;
  orderedQuantity: number;
  unitPrice: string;
  lineTotal: string;
}

const calculateOrderItems = (items: CreatePurchaseOrderInput['items']): { items: CalculatedOrderItem[]; subtotal: string } => {
  const seen = new Set<string>();
  try {
    const calculated = items.map((item) => {
      if (seen.has(item.productId)) throw new PurchaseOrderError(400, 'A product may appear only once per purchase order');
      seen.add(item.productId);
      if (!Number.isInteger(item.orderedQuantity) || item.orderedQuantity < 1 || item.orderedQuantity > MAX_QUANTITY) {
        throw new PurchaseOrderError(400, 'Ordered quantity must be a positive integer');
      }
      const lineTotal = calculateLineTotal(item.unitPrice, item.orderedQuantity);
      return { ...item, lineTotal };
    });
    return { items: calculated, subtotal: sumDecimalAmounts(calculated.map((item) => item.lineTotal)) };
  } catch (error) {
    if (error instanceof RangeError) throw new PurchaseOrderError(400, error.message);
    throw error;
  }
};

const assertActiveReferences = async (
  supplierId: string,
  warehouseId: string,
  productIds: string[],
  transaction: Transaction,
): Promise<void> => {
  // Product locks are always acquired in UUID order before the warehouse lock.
  for (const productId of [...new Set(productIds)].sort()) {
    const product = await Product.findByPk(productId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!product) throw new PurchaseOrderError(404, 'Product not found');
    if (!product.isActive) throw new PurchaseOrderError(409, `Product ${product.sku} is inactive`);
  }
  const supplier = await Supplier.findByPk(supplierId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!supplier) throw new PurchaseOrderError(404, 'Supplier not found');
  if (!supplier.isActive) throw new PurchaseOrderError(409, 'Supplier is inactive');
  const warehouse = await Warehouse.findByPk(warehouseId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!warehouse) throw new PurchaseOrderError(404, 'Warehouse not found');
  if (!warehouse.isActive) throw new PurchaseOrderError(409, 'Warehouse is inactive');
};

const makeOrderNumber = (): string => `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID()}`;
const makeReceiptNumber = (): string => `GRN-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID()}`;

const findOrder = async (id: string, transaction?: Transaction): Promise<PurchaseOrder> => {
  const order = await PurchaseOrder.findByPk(id, { include: orderAssociations, transaction });
  if (!order) throw new PurchaseOrderError(404, 'Purchase order not found');
  return order;
};

export const createPurchaseOrder = async (input: CreatePurchaseOrderInput, createdBy: string) => {
  const calculated = calculateOrderItems(input.items);
  try {
    const order = await sequelize.transaction(async (transaction) => {
      await assertActiveReferences(input.supplierId, input.warehouseId, calculated.items.map((item) => item.productId), transaction);
      const created = await PurchaseOrder.create({
        orderNumber: makeOrderNumber(),
        supplierId: input.supplierId,
        warehouseId: input.warehouseId,
        orderDate: input.orderDate ?? new Date(),
        expectedDeliveryDate: input.expectedDeliveryDate ?? null,
        status: PurchaseOrderStatus.Draft,
        subtotal: calculated.subtotal,
        totalAmount: calculated.subtotal,
        notes: input.notes ?? null,
        createdBy,
        approvedBy: null,
        approvedAt: null,
      }, { transaction });
      await PurchaseOrderItem.bulkCreate(calculated.items.map((item) => ({
        purchaseOrderId: created.id,
        productId: item.productId,
        orderedQuantity: item.orderedQuantity,
        receivedQuantity: 0,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })), { transaction });
      await recordAuditLog({ userId: createdBy, action: 'CREATE', entityType: 'purchase_order', entityId: created.id, newValues: { orderNumber: created.orderNumber, supplierId: created.supplierId, warehouseId: created.warehouseId, status: created.status, totalAmount: created.totalAmount } }, transaction);
      await recordOutboxEvent('PURCHASE_ORDER_CHANGED', 'purchase_order', created.id, { orderId: created.id }, transaction);
      return findOrder(created.id, transaction);
    });
    return publicPurchaseOrder(order);
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new PurchaseOrderError(409, 'Purchase order number or order item conflicts with an existing record');
    throw error;
  }
};

export const listPurchaseOrders = async (query: PurchaseOrderListQuery) => {
  const filters: WhereOptions[] = [];
  if (query.supplierId) filters.push({ supplierId: query.supplierId });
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
  const result = await PurchaseOrder.findAndCountAll({
    where: filters.length ? { [Op.and]: filters } : {},
    include: orderAssociations.slice(0, 2),
    distinct: true,
    order: [['orderDate', 'DESC'], ['id', 'ASC']],
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });
  return {
    purchaseOrders: result.rows.map(publicPurchaseOrder),
    pagination: { page: query.page, pageSize: query.pageSize, total: result.count, totalPages: Math.ceil(result.count / query.pageSize) },
  };
};

export const getPurchaseOrder = async (id: string) => publicPurchaseOrder(await findOrder(id));

export const updatePurchaseOrder = async (id: string, input: UpdatePurchaseOrderInput) => {
  const calculated = input.items ? calculateOrderItems(input.items) : undefined;
  return sequelize.transaction(async (transaction) => {
    const order = await PurchaseOrder.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!order) throw new PurchaseOrderError(404, 'Purchase order not found');
    if (order.status !== PurchaseOrderStatus.Draft) throw new PurchaseOrderError(409, 'Only draft purchase orders can be edited');
    const previousValues = { supplierId: order.supplierId, warehouseId: order.warehouseId, orderDate: order.orderDate, expectedDeliveryDate: order.expectedDeliveryDate, notes: order.notes, subtotal: order.subtotal, totalAmount: order.totalAmount };

    const supplierId = input.supplierId ?? order.supplierId;
    const warehouseId = input.warehouseId ?? order.warehouseId;
    const existingItems = calculated ? [] : await PurchaseOrderItem.findAll({ where: { purchaseOrderId: id }, order: [['productId', 'ASC']], transaction });
    const productIds = calculated?.items.map((item) => item.productId) ?? existingItems.map((item) => item.productId);
    await assertActiveReferences(supplierId, warehouseId, productIds, transaction);

    const values: Record<string, unknown> = {};
    if (input.supplierId) values.supplierId = input.supplierId;
    if (input.warehouseId) values.warehouseId = input.warehouseId;
    if (input.orderDate) values.orderDate = input.orderDate;
    if (input.expectedDeliveryDate !== undefined) values.expectedDeliveryDate = input.expectedDeliveryDate;
    if (input.notes !== undefined) values.notes = input.notes;
    if (calculated) {
      await PurchaseOrderItem.destroy({ where: { purchaseOrderId: id }, transaction });
      await PurchaseOrderItem.bulkCreate(calculated.items.map((item) => ({
        purchaseOrderId: id, productId: item.productId, orderedQuantity: item.orderedQuantity,
        receivedQuantity: 0, unitPrice: item.unitPrice, lineTotal: item.lineTotal,
      })), { transaction });
      values.subtotal = calculated.subtotal;
      values.totalAmount = calculated.subtotal;
    }
    await order.update(values, { transaction });
    await recordAuditLog({ action: 'UPDATE', entityType: 'purchase_order', entityId: order.id, previousValues, newValues: values }, transaction);
    await recordOutboxEvent('PURCHASE_ORDER_CHANGED', 'purchase_order', order.id, { orderId: order.id }, transaction);
    return publicPurchaseOrder(await findOrder(id, transaction));
  });
};

export const approvePurchaseOrder = async (id: string, approvedBy: string) => sequelize.transaction(async (transaction) => {
  const order = await PurchaseOrder.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!order) throw new PurchaseOrderError(404, 'Purchase order not found');
  if (order.status !== PurchaseOrderStatus.Draft) throw new PurchaseOrderError(409, 'Only draft purchase orders can be approved');
  await order.update({ status: PurchaseOrderStatus.Approved, approvedBy, approvedAt: new Date() }, { transaction });
  await recordAuditLog({ userId: approvedBy, action: 'APPROVE', entityType: 'purchase_order', entityId: order.id, previousValues: { status: PurchaseOrderStatus.Draft }, newValues: { status: PurchaseOrderStatus.Approved } }, transaction);
  await recordOutboxEvent('PURCHASE_ORDER_CHANGED', 'purchase_order', order.id, { orderId: order.id }, transaction);
  return publicPurchaseOrder(await findOrder(id, transaction));
});

export const cancelPurchaseOrder = async (id: string) => sequelize.transaction(async (transaction) => {
  const order = await PurchaseOrder.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!order) throw new PurchaseOrderError(404, 'Purchase order not found');
  if (![PurchaseOrderStatus.Draft, PurchaseOrderStatus.Approved].includes(order.status)) {
    throw new PurchaseOrderError(409, 'Only draft or approved purchase orders can be cancelled');
  }
  const items = await PurchaseOrderItem.findAll({ where: { purchaseOrderId: id }, order: [['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE });
  if (items.some((item) => item.receivedQuantity > 0)) throw new PurchaseOrderError(409, 'A purchase order with received goods cannot be cancelled');
  const previousStatus = order.status;
  await order.update({ status: PurchaseOrderStatus.Cancelled }, { transaction });
  await recordAuditLog({ action: 'CANCEL', entityType: 'purchase_order', entityId: order.id, previousValues: { status: previousStatus }, newValues: { status: PurchaseOrderStatus.Cancelled } }, transaction);
  await recordOutboxEvent('PURCHASE_ORDER_CHANGED', 'purchase_order', order.id, { orderId: order.id }, transaction);
  return publicPurchaseOrder(await findOrder(id, transaction));
});

const getReceiptByIdempotencyKey = async (key: string, transaction?: Transaction): Promise<GoodsReceipt | null> => GoodsReceipt.findOne({
  where: { idempotencyKey: key },
  transaction,
  ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}),
});

const makeReceiptHash = (orderId: string, input: CreateGoodsReceiptInput): string => {
  const items = [...input.items]
    .sort((left, right) => left.purchaseOrderItemId.localeCompare(right.purchaseOrderItemId))
    .map(({ purchaseOrderItemId, receivedQuantity }) => ({ purchaseOrderItemId, receivedQuantity }));
  return createHash('sha256').update(JSON.stringify({
    orderId,
    receivedDate: input.receivedDate?.toISOString() ?? null,
    notes: input.notes ?? null,
    items,
  })).digest('hex');
};

const findReceipt = async (id: string, transaction?: Transaction): Promise<GoodsReceipt> => {
  const receipt = await GoodsReceipt.findByPk(id, { include: receiptAssociations, transaction });
  if (!receipt) throw new PurchaseOrderError(404, 'Goods receipt not found');
  return receipt;
};

const findOrderReceipts = async (id: string, query: GoodsReceiptListQuery) => {
  const order = await PurchaseOrder.findByPk(id);
  if (!order) throw new PurchaseOrderError(404, 'Purchase order not found');
  if ((query.supplierId && query.supplierId !== order.supplierId)
    || (query.warehouseId && query.warehouseId !== order.warehouseId)) {
    return {
      goodsReceipts: [],
      pagination: { page: query.page, pageSize: query.pageSize, total: 0, totalPages: 0 },
    };
  }
  const filters: WhereOptions[] = [{ purchaseOrderId: id }];
  if (query.dateFrom || query.dateTo) {
    const range: Record<PropertyKey, Date> = {};
    if (query.dateFrom) range[Op.gte] = query.dateFrom;
    if (query.dateTo) range[Op.lte] = query.dateTo;
    filters.push({ receivedDate: range });
  }
  if (query.search) {
    const value = query.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
    filters.push(sqlWhere(fn('LOWER', col('receipt_number')), { [Op.like]: `%${value}%` }));
  }
  const result = await GoodsReceipt.findAndCountAll({
    where: { [Op.and]: filters },
    include: receiptAssociations,
    distinct: true,
    order: [['receivedDate', 'DESC'], ['id', 'ASC']],
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });
  return {
    goodsReceipts: result.rows.map(publicReceipt),
    pagination: { page: query.page, pageSize: query.pageSize, total: result.count, totalPages: Math.ceil(result.count / query.pageSize) },
  };
};

export const receivePurchaseOrder = async (
  orderId: string,
  input: CreateGoodsReceiptInput,
  receivedBy: string,
  idempotencyKey: string,
) => {
  const requestHash = makeReceiptHash(orderId, input);
  const prior = await getReceiptByIdempotencyKey(idempotencyKey);
  if (prior) {
    if (prior.requestHash !== requestHash) throw new PurchaseOrderError(409, 'Idempotency-Key was already used for a different receipt request');
    return publicReceipt(await findReceipt(prior.id));
  }

  try {
    const receipt = await sequelize.transaction(async (transaction) => {
      const order = await PurchaseOrder.findByPk(orderId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!order) throw new PurchaseOrderError(404, 'Purchase order not found');

      // The order lock serializes receipts for one order. Recheck the idempotency
      // key after acquiring it so concurrent retries replay the committed receipt.
      const existing = await getReceiptByIdempotencyKey(idempotencyKey, transaction);
      if (existing) {
        if (existing.requestHash !== requestHash) throw new PurchaseOrderError(409, 'Idempotency-Key was already used for a different receipt request');
        return findReceipt(existing.id, transaction);
      }

      if (![PurchaseOrderStatus.Approved, PurchaseOrderStatus.PartiallyReceived].includes(order.status)) {
        throw new PurchaseOrderError(409, 'Goods can only be received against approved or partially received purchase orders');
      }

      const orderItems = await PurchaseOrderItem.findAll({
        where: { purchaseOrderId: orderId },
        order: [['id', 'ASC']],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const itemsById = new Map(orderItems.map((item) => [item.id, item]));
      const requestedItems = [...input.items].sort((left, right) => left.purchaseOrderItemId.localeCompare(right.purchaseOrderItemId));
      const selected: Array<{ item: PurchaseOrderItem; quantity: number }> = [];
      for (const requested of requestedItems) {
        const item = itemsById.get(requested.purchaseOrderItemId);
        if (!item) throw new PurchaseOrderError(400, 'A receipt item does not belong to this purchase order');
        if (!Number.isInteger(requested.receivedQuantity) || requested.receivedQuantity <= 0) throw new PurchaseOrderError(400, 'Received quantities must be positive integers');
        if (requested.receivedQuantity > item.orderedQuantity - item.receivedQuantity) {
          throw new PurchaseOrderError(409, `Received quantity exceeds remaining quantity for purchase order item ${item.id}`);
        }
        selected.push({ item, quantity: requested.receivedQuantity });
      }

      // Lock all products in stable order before warehouse and inventory locks.
      for (const productId of [...new Set(selected.map(({ item }) => item.productId))].sort()) {
        const product = await Product.findByPk(productId, { transaction, lock: transaction.LOCK.UPDATE });
        if (!product) throw new PurchaseOrderError(404, 'Product not found');
        if (!product.isActive) throw new PurchaseOrderError(409, `Product ${product.sku} is inactive`);
      }
      const warehouse = await Warehouse.findByPk(order.warehouseId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!warehouse) throw new PurchaseOrderError(404, 'Warehouse not found');
      if (!warehouse.isActive) throw new PurchaseOrderError(409, 'Warehouse is inactive');

      const receipt = await GoodsReceipt.create({
        receiptNumber: makeReceiptNumber(),
        purchaseOrderId: orderId,
        receivedDate: input.receivedDate ?? new Date(),
        receivedBy,
        notes: input.notes ?? null,
        idempotencyKey,
        requestHash,
      }, { transaction });
      await recordAuditLog({ userId: receivedBy, action: 'POST_GOODS_RECEIPT', entityType: 'goods_receipt', entityId: receipt.id, newValues: { receiptNumber: receipt.receiptNumber, purchaseOrderId: orderId, receivedDate: receipt.receivedDate } }, transaction);
      await recordOutboxEvent('PURCHASE_ORDER_RECEIVED', 'purchase_order', orderId, { orderId, goodsReceiptId: receipt.id }, transaction);

      selected.sort((left, right) => left.item.productId.localeCompare(right.item.productId));
      for (const { item, quantity } of selected) {
        await GoodsReceiptItem.create({ goodsReceiptId: receipt.id, purchaseOrderItemId: item.id, receivedQuantity: quantity }, { transaction });
        await item.update({ receivedQuantity: item.receivedQuantity + quantity }, { transaction });
        const inventory = await ensureInventoryForStockInWithinTransaction(item.productId, order.warehouseId, transaction);
        await stockInWithinTransaction({
          inventoryId: inventory.id,
          quantity,
          referenceNumber: receipt.receiptNumber,
          notes: `Goods receipt ${receipt.receiptNumber}`,
        }, receivedBy, transaction);
      }

      const fullyReceived = orderItems.every((item) => item.receivedQuantity >= item.orderedQuantity);
      await order.update({
        status: fullyReceived ? PurchaseOrderStatus.Received : PurchaseOrderStatus.PartiallyReceived,
      }, { transaction });
      return findReceipt(receipt.id, transaction);
    });
    return publicReceipt(receipt);
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      const replay = await getReceiptByIdempotencyKey(idempotencyKey);
      if (replay) {
        if (replay.requestHash !== requestHash) throw new PurchaseOrderError(409, 'Idempotency-Key was already used for a different receipt request');
        return publicReceipt(await findReceipt(replay.id));
      }
      throw new PurchaseOrderError(409, 'Receipt number or idempotency key conflicts with an existing receipt');
    }
    throw error;
  }
};

export const listGoodsReceipts = async (query: GoodsReceiptListQuery) => {
  const filters: WhereOptions[] = [];
  if (query.purchaseOrderId) filters.push({ purchaseOrderId: query.purchaseOrderId });
  if (query.dateFrom || query.dateTo) {
    const range: Record<PropertyKey, Date> = {};
    if (query.dateFrom) range[Op.gte] = query.dateFrom;
    if (query.dateTo) range[Op.lte] = query.dateTo;
    filters.push({ receivedDate: range });
  }
  if (query.search) {
    const value = query.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
    filters.push(sqlWhere(fn('LOWER', col('receipt_number')), { [Op.like]: `%${value}%` }));
  }
  const purchaseOrderInclude = {
    model: PurchaseOrder,
    as: 'purchaseOrder',
    where: {
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
    },
    required: Boolean(query.supplierId || query.warehouseId),
    include: [
      { model: Supplier, as: 'supplier', attributes: ['id', 'code', 'name'] },
      { model: Warehouse, as: 'warehouse', attributes: ['id', 'code', 'name'] },
    ],
  };
  const result = await GoodsReceipt.findAndCountAll({
    where: filters.length ? { [Op.and]: filters } : {},
    include: [purchaseOrderInclude, receiptAssociations[1], receiptAssociations[2]],
    distinct: true,
    order: [['receivedDate', 'DESC'], ['id', 'ASC']],
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });
  return {
    goodsReceipts: result.rows.map(publicReceipt),
    pagination: { page: query.page, pageSize: query.pageSize, total: result.count, totalPages: Math.ceil(result.count / query.pageSize) },
  };
};

export const getGoodsReceipt = async (id: string) => {
  const receipt = await GoodsReceipt.findByPk(id, { include: receiptAssociations });
  if (!receipt) throw new PurchaseOrderError(404, 'Goods receipt not found');
  return publicReceipt(receipt);
};

export const listPurchaseOrderReceipts = findOrderReceipts;

// Exported for service tests to assert decimal calculations without persistence.
export const purchaseOrderLineTotal = calculateLineTotal;
export const purchaseOrderAmountFromCents = (cents: bigint): string => {
  if (cents < 0n || cents > MAX_DECIMAL_CENTS) throw new PurchaseOrderError(400, 'Purchase order total exceeds DECIMAL(15,2) range');
  return centsToDecimal(cents);
};
export const purchaseOrderUnitPriceCents = decimalToCents;
