import { NextFunction, Request, Response } from 'express';
import { Op, col, fn, literal, Model, ModelStatic, where as sqlWhere } from 'sequelize';
import { env } from '../config/env';
import {
  AuditLog, Category, CompanySettings, Customer, GoodsReceipt, Inventory, Invoice, InvoiceItem,
  InvoicePayment, Product, PurchaseOrder, PurchaseOrderItem, SalesOrder, SalesOrderItem,
  StockMovement, Supplier, TaxRate, Warehouse,
} from '../models';
import { SalesShipment, SalesShipmentItem } from '../models';
import { InvoiceStatus } from '../models/invoice';
import { auditLogQuerySchema, dashboardQuerySchema, reportQuerySchema } from '../validators/phase8';

const respond = (res: Response, data: unknown): void => { res.json({ status: 'ok', data }); };
type DashboardQuery = ReturnType<typeof dashboardQuerySchema.parse>;
const queryDashboard = (res: Response, req: Request): DashboardQuery => res.locals.validatedQuery ?? dashboardQuerySchema.parse(req.query);
const dateFilter = (start?: string, end?: string): Record<PropertyKey, Date> | undefined => start || end ? {
  ...(start ? { [Op.gte]: new Date(start) } : {}), ...(end ? { [Op.lte]: new Date(end) } : {}),
} : undefined;
const groupedTotals = async (model: typeof Invoice, where: Record<string, unknown>, associationFilter?: { warehouseId?: string }) => model.findAll({
  attributes: ['currency', [fn('SUM', col('total_amount')), 'amount']], where,
  include: associationFilter?.warehouseId ? [{ model: SalesOrder, as: 'salesOrder', attributes: [], where: { warehouseId: associationFilter.warehouseId }, required: true }] : [],
  group: ['currency'], raw: true,
});

export const dashboardSummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const q = queryDashboard(res, req);
    const inventoryWhere = q.warehouseId ? { warehouseId: q.warehouseId } : {};
    const [products, categories, warehouses, customers, suppliers, stock, lowStock, settings] = await Promise.all([
      Product.count({ where: { isActive: true } }), Category.count(), Warehouse.count(), Customer.count(), Supplier.count(),
      Inventory.findOne({ attributes: [[fn('COALESCE', fn('SUM', col('quantity')), 0), 'physical'], [fn('COALESCE', fn('SUM', col('reserved_quantity')), 0), 'reserved'], [literal('COALESCE(SUM(quantity - reserved_quantity), 0)'), 'available']], where: inventoryWhere, raw: true }),
      Inventory.count({ distinct: true, col: 'productId', where: { ...inventoryWhere, [Op.and]: [sqlWhere(col('Inventory.quantity'), Op.lte, col('Inventory.reorder_level'))] } }),
      CompanySettings.findOne({ where: { singletonKey: 1 }, attributes: ['currency'], raw: true }),
    ]);
    const data: Record<string, unknown> = { activeProducts: products, categories, warehouses, customers, suppliers, inventory: stock, lowStockProducts: lowStock };
    if (req.auth?.role !== 'Staff') {
      const orderDate = dateFilter(q.startDate, q.endDate);
      const invoiceWhere = { status: { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid, InvoiceStatus.Paid] }, ...(dateFilter(q.startDate, q.endDate) ? { invoiceDate: dateFilter(q.startDate, q.endDate) } : {}), ...(q.currency ? { currency: q.currency } : {}) };
      const paymentWhere: Record<string, unknown> = { ...(q.currency ? { currency: q.currency } : {}), ...(dateFilter(q.startDate, q.endDate) ? { paymentDate: dateFilter(q.startDate, q.endDate) } : {}) };
      const orderInclude = q.warehouseId ? [{ model: SalesOrder, as: 'salesOrder', attributes: [], where: { warehouseId: q.warehouseId }, required: true }] : [];
      const [salesOrders, purchaseOrders, invoices, issuedRevenue, payments, outstanding, overdue, orderedSales, orderedPurchases] = await Promise.all([
        SalesOrder.findAll({ attributes: ['status', [fn('COUNT', col('id')), 'count']], where: { ...(orderDate ? { orderDate: orderDate as never } : {}), ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}) }, group: ['status'], raw: true }),
        PurchaseOrder.findAll({ attributes: ['status', [fn('COUNT', col('id')), 'count']], where: { ...(orderDate ? { orderDate: orderDate as never } : {}), ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}) }, group: ['status'], raw: true }),
        Invoice.findAll({ attributes: ['status', [fn('COUNT', col('id')), 'count']], where: { ...(q.currency ? { currency: q.currency } : {}), ...(dateFilter(q.startDate, q.endDate) ? { invoiceDate: dateFilter(q.startDate, q.endDate) } : {}) }, include: orderInclude, group: ['status'], raw: true }),
        groupedTotals(Invoice, invoiceWhere, { warehouseId: q.warehouseId }),
        InvoicePayment.findAll({ attributes: ['currency', [fn('SUM', col('amount')), 'amount']], where: paymentWhere, include: q.warehouseId ? [{ model: Invoice, as: 'invoice', attributes: [], include: [{ model: SalesOrder, as: 'salesOrder', attributes: [], where: { warehouseId: q.warehouseId }, required: true }] }] : [], group: ['currency'], raw: true }),
        Invoice.findAll({ attributes: ['currency', [fn('SUM', col('balance_amount')), 'amount']], where: { ...invoiceWhere, status: { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid] } }, include: orderInclude, group: ['currency'], raw: true }),
        Invoice.findAll({ attributes: ['currency', [fn('SUM', col('balance_amount')), 'amount']], where: { ...invoiceWhere, status: { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid] }, dueDate: { [Op.lt]: new Date() }, balanceAmount: { [Op.gt]: '0' } }, include: orderInclude, group: ['currency'], raw: true }),
        SalesOrder.findAll({ attributes: [[fn('SUM', col('total_amount')), 'amount']], where: { ...(orderDate ? { orderDate: orderDate as never } : {}), ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}), status: { [Op.ne]: 'CANCELLED' } }, raw: true }),
        PurchaseOrder.findAll({ attributes: [[fn('SUM', col('total_amount')), 'amount']], where: { ...(orderDate ? { orderDate: orderDate as never } : {}), ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}), status: { [Op.ne]: 'CANCELLED' } }, raw: true }),
      ]);
      const orderCurrency = (settings as { currency?: string } | null)?.currency ?? null;
      Object.assign(data, {
        salesOrdersByStatus: salesOrders, purchaseOrdersByStatus: purchaseOrders, invoicesByStatus: invoices,
        orderedSalesByCurrency: orderCurrency ? [{ currency: orderCurrency, amount: (orderedSales[0] as { amount?: string })?.amount ?? '0' }] : [],
        orderedPurchasesByCurrency: orderCurrency ? [{ currency: orderCurrency, amount: (orderedPurchases[0] as { amount?: string })?.amount ?? '0' }] : [],
        issuedInvoicesByCurrency: issuedRevenue, recordedPaymentsByCurrency: payments,
        outstandingInvoicesByCurrency: outstanding, overdueInvoicesByCurrency: overdue,
      });
    }
    respond(res, data);
  } catch (error) { next(error); }
};

export const dashboardInventory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { const q = queryDashboard(res, req); respond(res, await Inventory.findAll({ attributes: ['warehouseId', [fn('SUM', col('quantity')), 'physical'], [fn('SUM', col('reserved_quantity')), 'reserved'], [literal('SUM(quantity - reserved_quantity)'), 'available']], where: q.warehouseId ? { warehouseId: q.warehouseId } : {}, group: ['warehouseId'], order: [['warehouseId', 'ASC']], raw: true })); }
  catch (error) { next(error); }
};

export const dashboardSalesTrend = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const q = queryDashboard(res, req); const format = q.groupBy === 'monthly' ? '%Y-%m' : '%Y-%m-%d';
    const orderWhere = { ...(dateFilter(q.startDate, q.endDate) ? { orderDate: dateFilter(q.startDate, q.endDate) as never } : {}), ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}), status: { [Op.ne]: 'CANCELLED' } };
    const invoiceWhere = { status: { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid, InvoiceStatus.Paid] }, ...(dateFilter(q.startDate, q.endDate) ? { invoiceDate: dateFilter(q.startDate, q.endDate) as never } : {}), ...(q.currency ? { currency: q.currency } : {}) };
    const paymentWhere = { ...(dateFilter(q.startDate, q.endDate) ? { paymentDate: dateFilter(q.startDate, q.endDate) as never } : {}), ...(q.currency ? { currency: q.currency } : {}) };
    const [orders, invoices, collected, settings] = await Promise.all([
      SalesOrder.findAll({ attributes: [[fn('DATE_FORMAT', col('order_date'), format), 'period'], [fn('SUM', col('total_amount')), 'orderedAmount']], where: orderWhere, group: ['period'], order: [[literal('period'), 'ASC']], raw: true }),
      Invoice.findAll({ attributes: [[fn('DATE_FORMAT', col('invoice_date'), format), 'period'], 'currency', [fn('SUM', col('total_amount')), 'invoicedAmount']], where: invoiceWhere, include: req.query.warehouseId ? [{ model: SalesOrder, as: 'salesOrder', attributes: [], where: { warehouseId: q.warehouseId }, required: true }] : [], group: ['period', 'currency'], order: [[literal('period'), 'ASC']], raw: true }),
      InvoicePayment.findAll({ attributes: [[fn('DATE_FORMAT', col('payment_date'), format), 'period'], 'currency', [fn('SUM', col('amount')), 'collectedAmount']], where: paymentWhere, include: q.warehouseId ? [{ model: Invoice, as: 'invoice', attributes: [], include: [{ model: SalesOrder, as: 'salesOrder', attributes: [], where: { warehouseId: q.warehouseId }, required: true }] }] : [], group: ['period', 'currency'], order: [[literal('period'), 'ASC']], raw: true }),
      CompanySettings.findOne({ where: { singletonKey: 1 }, attributes: ['currency'], raw: true }),
    ]);
    const currency = (settings as { currency?: string } | null)?.currency ?? null;
    respond(res, { orderedSales: currency && (!q.currency || q.currency === currency) ? orders.map((row) => ({ ...row, currency })) : [], invoicedSales: invoices, collectedPayments: collected });
  } catch (error) { next(error); }
};

export const dashboardPurchaseTrend = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const q = queryDashboard(res, req); const format = q.groupBy === 'monthly' ? '%Y-%m' : '%Y-%m-%d';
    const [orders, settings] = await Promise.all([
      PurchaseOrder.findAll({ attributes: [[fn('DATE_FORMAT', col('order_date'), format), 'period'], [fn('SUM', col('total_amount')), 'orderedAmount'], [fn('COUNT', col('id')), 'orderCount']], where: { ...(dateFilter(q.startDate, q.endDate) ? { orderDate: dateFilter(q.startDate, q.endDate) as never } : {}), ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}), status: { [Op.ne]: 'CANCELLED' } }, group: ['period'], order: [[literal('period'), 'ASC']], raw: true }),
      CompanySettings.findOne({ where: { singletonKey: 1 }, attributes: ['currency'], raw: true }),
    ]);
    const currency = (settings as { currency?: string } | null)?.currency ?? null;
    respond(res, { orderedPurchases: currency && (!q.currency || q.currency === currency) ? orders.map((row) => ({ ...row, currency })) : [] });
  } catch (error) { next(error); }
};

export const dashboardTopProducts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const q = queryDashboard(res, req);
    const where: string[] = []; const replacements: Record<string, unknown> = {};
    if (q.startDate) { where.push('ss.shipped_date >= :startDate'); replacements.startDate = q.startDate; }
    if (q.endDate) { where.push('ss.shipped_date <= :endDate'); replacements.endDate = q.endDate; }
    if (q.warehouseId) { where.push('so.warehouse_id = :warehouseId'); replacements.warehouseId = q.warehouseId; }
    const { sequelize } = await import('../config/database');
    const sql = `SELECT p.id, p.name, p.sku, SUM(ssi.shipped_quantity) AS fulfilledQuantity FROM sales_shipment_items ssi JOIN sales_shipments ss ON ss.id=ssi.sales_shipment_id JOIN sales_orders so ON so.id=ss.sales_order_id JOIN sales_order_items soi ON soi.id=ssi.sales_order_item_id JOIN products p ON p.id=soi.product_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} GROUP BY p.id, p.name, p.sku ORDER BY fulfilledQuantity DESC, p.id ASC LIMIT 10`;
    const [rows] = await sequelize.query(sql, { replacements }); respond(res, rows);
  } catch (error) { next(error); }
};

export const dashboardPaymentSummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const q = queryDashboard(res, req);
    const invoiceWhere = { status: { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid, InvoiceStatus.Paid] }, ...(q.currency ? { currency: q.currency } : {}), ...(dateFilter(q.startDate, q.endDate) ? { invoiceDate: dateFilter(q.startDate, q.endDate) as never } : {}) };
    const paymentWhere = { ...(q.currency ? { currency: q.currency } : {}), ...(dateFilter(q.startDate, q.endDate) ? { paymentDate: dateFilter(q.startDate, q.endDate) as never } : {}) };
    const salesOrderFilter = q.warehouseId ? [{ model: SalesOrder, as: 'salesOrder', attributes: [], where: { warehouseId: q.warehouseId }, required: true }] : [];
    const invoiceFilter = q.warehouseId ? [{ model: Invoice, as: 'invoice', attributes: [], include: salesOrderFilter }] : [];
    const [recorded, outstanding, overdue] = await Promise.all([
      InvoicePayment.findAll({ attributes: ['currency', [fn('SUM', col('amount')), 'amount']], where: paymentWhere, include: invoiceFilter, group: ['currency'], raw: true }),
      Invoice.findAll({ attributes: ['currency', [fn('SUM', col('balance_amount')), 'amount']], where: { ...invoiceWhere, status: { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid] } }, include: salesOrderFilter, group: ['currency'], raw: true }),
      Invoice.findAll({ attributes: ['currency', [fn('SUM', col('balance_amount')), 'amount']], where: { ...invoiceWhere, status: { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid] }, dueDate: { [Op.lt]: new Date() }, balanceAmount: { [Op.gt]: '0' } }, include: salesOrderFilter, group: ['currency'], raw: true }),
    ]);
    respond(res, { recordedPaymentsByCurrency: recorded, outstandingByCurrency: outstanding, overdueByCurrency: overdue });
  } catch (error) { next(error); }
};

const reportModels = { inventory: Inventory, 'stock-movements': StockMovement, purchases: PurchaseOrder, sales: SalesOrder, invoices: Invoice, payments: InvoicePayment, 'low-stock': Inventory, 'overdue-invoices': Invoice } as const;
type ReportName = keyof typeof reportModels;
const reportIncludes = (name: ReportName, q: ReturnType<typeof reportQuerySchema.parse>) => {
  const productFilter = q.productId || q.categoryId;
  const productWhere = { ...(q.productId ? { id: q.productId } : {}), ...(q.categoryId ? { categoryId: q.categoryId } : {}) };
  const product = (as = 'product', required = Boolean(productFilter)) => ({ model: Product, as, attributes: undefined, where: productFilter ? productWhere : undefined, required, include: q.categoryId ? [{ model: Category, as: 'category', attributes: [], where: { id: q.categoryId }, required: true }] : [] });
  const warehouse = (required = Boolean(q.warehouseId)) => ({ model: Warehouse, as: 'warehouse', attributes: undefined, where: q.warehouseId ? { id: q.warehouseId } : undefined, required });
  if (name === 'inventory' || name === 'low-stock') return [product('product', Boolean(productFilter)), warehouse(Boolean(q.warehouseId))];
  if (name === 'stock-movements') return [{ model: Inventory, as: 'inventory', required: true, include: [product('product', Boolean(productFilter)), warehouse(Boolean(q.warehouseId))] }];
  if (name === 'purchases') return [
    { model: Supplier, as: 'supplier', where: q.supplierId ? { id: q.supplierId } : undefined, required: Boolean(q.supplierId) },
    warehouse(Boolean(q.warehouseId)),
    { model: PurchaseOrderItem, as: 'items', required: Boolean(productFilter), include: [product('product', Boolean(productFilter))] },
  ];
  if (name === 'sales') return [
    { model: Customer, as: 'customer', where: q.customerId ? { id: q.customerId } : undefined, required: Boolean(q.customerId) },
    warehouse(Boolean(q.warehouseId)),
    { model: SalesOrderItem, as: 'items', required: Boolean(productFilter), include: [product('product', Boolean(productFilter))] },
  ];
  if (name === 'invoices' || name === 'overdue-invoices') return [
    { model: Customer, as: 'customer', where: q.customerId ? { id: q.customerId } : undefined, required: Boolean(q.customerId) },
    { model: SalesOrder, as: 'salesOrder', where: q.warehouseId ? { warehouseId: q.warehouseId } : undefined, required: Boolean(q.warehouseId) },
    { model: InvoiceItem, as: 'items', required: Boolean(productFilter), include: [product('product', Boolean(productFilter))] },
  ];
  return [{ model: Invoice, as: 'invoice', required: Boolean(q.customerId || q.warehouseId), where: q.invoiceStatus ? { status: q.invoiceStatus } : undefined, include: [{ model: Customer, as: 'customer', where: q.customerId ? { id: q.customerId } : undefined, required: Boolean(q.customerId) }, { model: SalesOrder, as: 'salesOrder', where: q.warehouseId ? { warehouseId: q.warehouseId } : undefined, required: Boolean(q.warehouseId) }] }];
};
const csvHeaders: Record<ReportName, string[]> = {
  inventory: ['id', 'product.name', 'product.sku', 'warehouse.name', 'quantity', 'reservedQuantity', 'reorderLevel'],
  'low-stock': ['id', 'product.name', 'product.sku', 'warehouse.name', 'quantity', 'reservedQuantity', 'reorderLevel'],
  'stock-movements': ['id', 'movementType', 'quantityDelta', 'previousQuantity', 'newQuantity', 'referenceNumber', 'createdAt'],
  purchases: ['id', 'orderNumber', 'status', 'supplier.name', 'warehouse.name', 'orderDate', 'totalAmount'],
  sales: ['id', 'orderNumber', 'status', 'customer.name', 'warehouse.name', 'orderDate', 'totalAmount'],
  invoices: ['id', 'invoiceNumber', 'status', 'customer.name', 'currency', 'invoiceDate', 'dueDate', 'totalAmount', 'paidAmount', 'balanceAmount'],
  payments: ['id', 'paymentNumber', 'paymentMethod', 'currency', 'paymentDate', 'amount', 'invoice.invoiceNumber', 'invoice.customer.name'],
  'overdue-invoices': ['id', 'invoiceNumber', 'status', 'customer.name', 'currency', 'invoiceDate', 'dueDate', 'totalAmount', 'paidAmount', 'balanceAmount'],
};
const valueAt = (row: Record<string, unknown>, path: string): unknown => path.split('.').reduce<unknown>((value, key) => value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined, row);
export const csvCell = (raw: unknown): string => {
  let value = raw == null ? '' : typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
  if (/^[\u0000-\u0020]*[=+\-@]/.test(value)) value = `'${value}`;
  return `"${value.replace(/"/g, '""')}"`;
};
export const report = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const resource = req.params.report as ReportName;
    const Model = reportModels[resource] as ModelStatic<Model>;
    const q = (res.locals.validatedQuery ?? reportQuerySchema.parse(req.query)) as ReturnType<typeof reportQuerySchema.parse>;
    const maxRows = q.format === 'csv' ? env.CSV_EXPORT_MAX_ROWS : 100;
    if (q.pageSize > maxRows) { res.status(400).json({ status: 'error', message: `pageSize cannot exceed ${maxRows}` }); return; }
    const dateField = resource === 'purchases' || resource === 'sales' ? 'orderDate' : resource === 'invoices' ? 'invoiceDate' : resource === 'overdue-invoices' ? 'dueDate' : resource === 'payments' ? 'paymentDate' : 'createdAt';
    const status = q.purchaseOrderStatus ?? q.salesOrderStatus ?? q.invoiceStatus ?? q.status;
    const where: Record<string | symbol, unknown> = {};
    const date = dateFilter(q.startDate, q.endDate); if (date) where[dateField] = date;
    if (resource === 'low-stock') where[Op.and] = [sqlWhere(col('Inventory.quantity'), Op.lte, col('Inventory.reorder_level'))];
    if (resource === 'overdue-invoices') Object.assign(where, { status: status && [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid].includes(status as InvoiceStatus) ? status : { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid] }, dueDate: { [Op.lt]: new Date() }, balanceAmount: { [Op.gt]: '0' } });
    if (status && ['purchases', 'sales', 'invoices'].includes(resource)) where.status = status;
    if (q.currency && ['invoices', 'overdue-invoices'].includes(resource)) where.currency = q.currency;
    if (q.currency && resource === 'payments') where.currency = q.currency;
    if (q.paymentMethod && resource === 'payments') where.paymentMethod = q.paymentMethod;
    if (q.search && ['purchases', 'sales', 'invoices', 'overdue-invoices', 'payments'].includes(resource)) {
      const fields = resource === 'invoices' || resource === 'overdue-invoices' ? ['invoice_number'] : resource === 'purchases' ? ['order_number'] : resource === 'sales' ? ['order_number'] : ['payment_number'];
      const term = `%${q.search!.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;
      where[Op.and] = [...(where[Op.and] as unknown[] ?? []), { [Op.or]: fields.map((field) => sqlWhere(fn('LOWER', col(field)), { [Op.like]: term })) }];
    }
    if (resource === 'inventory' || resource === 'low-stock') { if (q.warehouseId) where.warehouseId = q.warehouseId; }
    if (resource === 'stock-movements' && q.warehouseId) { /* applied through the inventory include */ }
    if (resource === 'purchases' && q.supplierId) where.supplierId = q.supplierId;
    if (resource === 'sales' && q.customerId) where.customerId = q.customerId;
    if ((resource === 'invoices' || resource === 'overdue-invoices') && q.customerId) where.customerId = q.customerId;
    const result = await Model.findAndCountAll({ where, include: reportIncludes(resource, q) as never, distinct: true, limit: q.pageSize, offset: (q.page - 1) * q.pageSize, order: [[dateField, 'DESC'], ['id', 'DESC']] });
    if (q.format === 'csv') {
      const rows = result.rows.map((item) => item.get({ plain: true }) as Record<string, unknown>);
      const headers = csvHeaders[resource];
      const data = [headers.map((header) => csvCell(header.replace(/[._]/g, ' '))).join(','), ...rows.map((row) => headers.map((header) => csvCell(valueAt(row, header))).join(','))].join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="${resource}.csv"`); res.send(`\uFEFF${data}`); return;
    }
    respond(res, { items: result.rows, pagination: { page: q.page, pageSize: q.pageSize, total: result.count, totalPages: Math.ceil(result.count / q.pageSize) } });
  } catch (error) { next(error); }
};
export const listAuditLogs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const q = res.locals.validatedQuery as ReturnType<typeof auditLogQuerySchema.parse>;
    const page = q.page; const pageSize = q.pageSize;
    const where: Record<string, unknown> = {};
    for (const key of ['userId', 'action', 'entityType', 'entityId'] as const) if (q[key]) where[key] = q[key];
    const date = dateFilter(q.startDate, q.endDate); if (date) where.createdAt = date;
    const result = await AuditLog.findAndCountAll({ where, limit: pageSize, offset: (page - 1) * pageSize, order: [['createdAt', 'DESC'], ['id', 'DESC']] });
    respond(res, { items: result.rows, pagination: { page, pageSize, total: result.count, totalPages: Math.ceil(result.count / pageSize) } });
  } catch (error) { next(error); }
};
export const getAuditLog = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { const row = await AuditLog.findByPk(req.params.id); if (!row) { res.status(404).json({ status: 'error', message: 'Audit log not found' }); return; } respond(res, row); }
  catch (error) { next(error); }
};
