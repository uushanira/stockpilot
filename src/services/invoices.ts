import { createHash, randomUUID } from 'node:crypto';
import { col, fn, Includeable, Op, Transaction, UniqueConstraintError, where as sqlWhere, WhereOptions } from 'sequelize';
import { sequelize } from '../config/database';
import { recordAuditLog, recordOutboxEvent } from './outbox';
import {
  CompanySettings, Customer, Invoice, InvoiceDiscountType, InvoiceItem, InvoicePayment,
  InvoiceStatus, PaymentMethod, Product, SalesOrder, SalesShipment, SalesShipmentItem,
  SalesOrderItem, TaxRate, User,
} from '../models';
import {
  calculateTaxUnits, currencyPrecision, formatCurrencyAmount, normalizeCurrency,
  formatPersistedCurrencyAmount, parseCurrencyAmount, parsePersistedCurrencyAmount,
  parsePercentageRate, roundDecimalToCurrency, sumCurrencyAmounts,
} from './currency-money';
import { assertBillingSettingsConfigured, BillingSettingsError } from './billing-settings';
import {
  CreateInvoiceInput, InvoiceListQuery, InvoicePaymentListQuery, RecordPaymentInput, UpdateInvoiceInput,
} from '../validators/billing';

export class InvoiceError extends Error {
  constructor(public readonly statusCode: number, message: string) { super(message); this.name = 'InvoiceError'; }
}

const detailIncludes: Includeable[] = [
  { model: Customer, as: 'customer' },
  { model: SalesOrder, as: 'salesOrder' },
  { model: SalesShipment, as: 'salesShipment' },
  { model: InvoiceItem, as: 'items', order: [['id', 'ASC']] },
  { model: InvoicePayment, as: 'payments', order: [['paymentDate', 'ASC'], ['id', 'ASC']] },
];
const shipmentInvoiceIncludes: Includeable[] = [
  { model: SalesOrder, as: 'salesOrder', include: [{ model: Customer, as: 'customer' }] },
  {
    model: SalesShipmentItem,
    as: 'items',
    include: [{
      model: SalesOrderItem,
      as: 'salesOrderItem',
      include: [{ model: Product, as: 'product', include: [{ model: TaxRate, as: 'taxRate' }] }],
    }],
  },
];

const isOverdue = (invoice: Invoice): boolean => {
  if (![InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid].includes(invoice.status)
    || parsePersistedCurrencyAmount(String(invoice.balanceAmount), invoice.currency) <= 0n) return false;
  const due = new Date(invoice.dueDate);
  due.setUTCHours(0, 0, 0, 0);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return due.getTime() < today.getTime();
};

const publicInvoiceItem = (item: InvoiceItem, currency: string) => ({
  id: item.id,
  invoiceId: item.invoiceId,
  salesShipmentItemId: item.salesShipmentItemId,
  taxRateId: item.taxRateId,
  productId: item.productId,
  productNameSnapshot: item.productNameSnapshot,
  productCodeSnapshot: item.productCodeSnapshot,
  quantity: item.quantity,
  unitPrice: formatPersistedCurrencyAmount(String(item.unitPrice), currency),
  discountType: item.discountType,
  discountAmount: formatPersistedCurrencyAmount(String(item.discountAmount), currency),
  taxableAmount: formatPersistedCurrencyAmount(String(item.taxableAmount), currency),
  taxRate: String(item.taxRate),
  taxNameSnapshot: item.taxNameSnapshot,
  taxAmount: formatPersistedCurrencyAmount(String(item.taxAmount), currency),
  lineTotal: formatPersistedCurrencyAmount(String(item.lineTotal), currency),
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

const publicPayment = (payment: InvoicePayment) => ({
  id: payment.id,
  paymentNumber: payment.paymentNumber,
  invoiceId: payment.invoiceId,
  amount: formatPersistedCurrencyAmount(String(payment.amount), payment.currency),
  currency: payment.currency,
  paymentDate: payment.paymentDate,
  paymentMethod: payment.paymentMethod,
  referenceNumber: payment.referenceNumber,
  notes: payment.notes,
  recordedBy: payment.recordedBy,
  createdAt: payment.createdAt,
});

const publicInvoice = (invoice: Invoice) => ({
  id: invoice.id,
  invoiceNumber: invoice.invoiceNumber,
  salesOrderId: invoice.salesOrderId,
  salesShipmentId: invoice.salesShipmentId,
  customerId: invoice.customerId,
  invoiceDate: invoice.invoiceDate,
  dueDate: invoice.dueDate,
  currency: invoice.currency,
  subtotal: formatPersistedCurrencyAmount(String(invoice.subtotal), invoice.currency),
  discountAmount: formatPersistedCurrencyAmount(String(invoice.discountAmount), invoice.currency),
  taxableAmount: formatPersistedCurrencyAmount(String(invoice.taxableAmount), invoice.currency),
  taxAmount: formatPersistedCurrencyAmount(String(invoice.taxAmount), invoice.currency),
  totalAmount: formatPersistedCurrencyAmount(String(invoice.totalAmount), invoice.currency),
  paidAmount: formatPersistedCurrencyAmount(String(invoice.paidAmount), invoice.currency),
  balanceAmount: formatPersistedCurrencyAmount(String(invoice.balanceAmount), invoice.currency),
  status: invoice.status,
  isOverdue: isOverdue(invoice),
  notes: invoice.notes,
  billingAddressSnapshot: invoice.billingAddressSnapshot,
  companyDetailsSnapshot: invoice.companyDetailsSnapshot,
  createdBy: invoice.createdBy,
  issuedAt: invoice.issuedAt,
  items: invoice.items?.map((item) => publicInvoiceItem(item, invoice.currency)),
  payments: invoice.payments?.map(publicPayment),
  createdAt: invoice.createdAt,
  updatedAt: invoice.updatedAt,
});

export interface InvoiceLineCalculationInput {
  salesShipmentItemId: string;
  productId: string;
  productName: string;
  productCode: string;
  taxRateId: string | null;
  taxName: string;
  taxRate: string;
  quantity: number;
  unitPrice: string;
}
interface CalculatedLine extends InvoiceLineCalculationInput {
  discountType: InvoiceDiscountType;
  discountAmount: string;
  taxableAmount: string;
  taxAmount: string;
  lineTotal: string;
}
interface DiscountInput { salesShipmentItemId: string; discountType: InvoiceDiscountType; discountValue: string }

export const calculateInvoiceLine = (source: InvoiceLineCalculationInput, currency: string, discount?: DiscountInput): CalculatedLine => {
  const unitPrice = roundDecimalToCurrency(source.unitPrice, currency);
  const subtotal = unitPrice * BigInt(source.quantity);
  const discountType = discount?.discountType ?? InvoiceDiscountType.Fixed;
  let discountUnits = 0n;
  if (discount) {
    if (discount.discountType === InvoiceDiscountType.Percentage) {
      discountUnits = calculateTaxUnits(subtotal, parsePercentageRate(discount.discountValue));
    } else {
      discountUnits = parseCurrencyAmount(discount.discountValue, currency);
    }
  }
  if (discountUnits > subtotal) throw new InvoiceError(400, `Discount exceeds line subtotal for shipment item ${source.salesShipmentItemId}`);
  const taxable = subtotal - discountUnits;
  const tax = calculateTaxUnits(taxable, parsePercentageRate(source.taxRate));
  return {
    ...source,
    unitPrice: formatCurrencyAmount(unitPrice, currency),
    discountType,
    discountAmount: formatCurrencyAmount(discountUnits, currency),
    taxableAmount: formatCurrencyAmount(taxable, currency),
    taxAmount: formatCurrencyAmount(tax, currency),
    lineTotal: formatCurrencyAmount(taxable + tax, currency),
  };
};

const calculateTotals = (lines: CalculatedLine[], currency: string) => {
  const unitPrices = lines.map((line) => roundDecimalToCurrency(line.unitPrice, currency) * BigInt(line.quantity));
  const subtotal = sumCurrencyAmounts(unitPrices, currency);
  const discountAmount = sumCurrencyAmounts(lines.map((line) => parseCurrencyAmount(line.discountAmount, currency)), currency);
  const taxableAmount = sumCurrencyAmounts(lines.map((line) => parseCurrencyAmount(line.taxableAmount, currency)), currency);
  const taxAmount = sumCurrencyAmounts(lines.map((line) => parseCurrencyAmount(line.taxAmount, currency)), currency);
  const totalAmount = sumCurrencyAmounts(lines.map((line) => parseCurrencyAmount(line.lineTotal, currency)), currency);
  return {
    subtotal: formatCurrencyAmount(subtotal, currency),
    discountAmount: formatCurrencyAmount(discountAmount, currency),
    taxableAmount: formatCurrencyAmount(taxableAmount, currency),
    taxAmount: formatCurrencyAmount(taxAmount, currency),
    totalAmount: formatCurrencyAmount(totalAmount, currency),
  };
};

const calculateLines = (sources: InvoiceLineCalculationInput[], currency: string, discounts: DiscountInput[] = []) => {
  const discountMap = new Map(discounts.map((discount) => [discount.salesShipmentItemId, discount]));
  for (const discount of discounts) {
    if (!sources.some((source) => source.salesShipmentItemId === discount.salesShipmentItemId)) {
      throw new InvoiceError(400, 'A discount references a shipment item that is not on this invoice');
    }
  }
  try {
    const lines = sources.map((source) => calculateInvoiceLine(source, currency, discountMap.get(source.salesShipmentItemId)));
    return { lines, totals: calculateTotals(lines, currency) };
  } catch (error) {
    if (error instanceof RangeError) throw new InvoiceError(400, error.message);
    throw error;
  }
};

const dueDateFromTerms = (invoiceDate: Date, days: number) => {
  const dueDate = new Date(invoiceDate);
  dueDate.setUTCDate(dueDate.getUTCDate() + days);
  return dueDate;
};
const makeInvoiceNumber = (prefix: string) => `${prefix}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID()}`;

const findInvoice = async (id: string, transaction?: Transaction) => {
  const invoice = await Invoice.findByPk(id, { include: detailIncludes, transaction });
  if (!invoice) throw new InvoiceError(404, 'Invoice not found');
  return invoice;
};

export const generateInvoice = async (input: CreateInvoiceInput, createdBy: string) => {
  try {
    const invoice = await sequelize.transaction(async (transaction) => {
      const shipmentLock = await SalesShipment.findByPk(input.salesShipmentId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!shipmentLock) throw new InvoiceError(404, 'Sales shipment not found');
      const existing = await Invoice.findOne({ where: { salesShipmentId: shipmentLock.id }, transaction, lock: transaction.LOCK.UPDATE });
      if (existing) throw new InvoiceError(409, 'An invoice already exists for this shipment');

      const shipment = await SalesShipment.findByPk(shipmentLock.id, { include: shipmentInvoiceIncludes, transaction });
      if (!shipment?.salesOrder?.customer) throw new InvoiceError(409, 'Sales shipment billing details could not be loaded');
      const shipmentItems = shipment.items ?? [];
      if (!shipmentItems.length) throw new InvoiceError(409, 'Cannot invoice an empty shipment');
      const settings = await assertBillingSettingsConfigured(transaction);
      let currency: string;
      try { currency = normalizeCurrency(input.currency ?? settings.currency); }
      catch (error) { throw new InvoiceError(400, (error as Error).message); }

      const customer = await Customer.findByPk(shipment.salesOrder.customerId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!customer) throw new InvoiceError(404, 'Invoice customer no longer exists');
      const productIds = [...new Set(shipmentItems.map((line) => line.salesOrderItem?.productId).filter((id): id is string => Boolean(id)))].sort();
      const products = new Map<string, Product>();
      for (const productId of productIds) {
        const product = await Product.findByPk(productId, { transaction, lock: transaction.LOCK.UPDATE });
        if (!product) throw new InvoiceError(404, 'A shipment product no longer exists');
        products.set(productId, product);
      }
      const taxIds = [...new Set([...products.values()].map((product) => product.taxRateId).filter((id): id is string => Boolean(id)))].sort();
      const rates = new Map<string, TaxRate>();
      for (const taxId of taxIds) {
        const rate = await TaxRate.findByPk(taxId, { transaction, lock: transaction.LOCK.UPDATE });
        if (!rate) throw new InvoiceError(409, 'A product tax rate no longer exists');
        rates.set(taxId, rate);
      }
      const sources: InvoiceLineCalculationInput[] = shipmentItems.map((shipmentItem) => {
        const orderItem = shipmentItem.salesOrderItem;
        const product = orderItem && products.get(orderItem.productId);
        if (!orderItem || !product) throw new InvoiceError(409, 'Shipment item product details are incomplete');
        const rate = product.taxRateId ? rates.get(product.taxRateId) : undefined;
        return {
          salesShipmentItemId: shipmentItem.id,
          productId: product.id,
          productName: product.name,
          productCode: product.sku,
          taxRateId: rate?.id ?? null,
          taxName: rate?.name ?? 'Zero rated',
          taxRate: rate ? String(rate.rate) : '0.0000',
          quantity: shipmentItem.shippedQuantity,
          unitPrice: String(orderItem.unitPrice),
        };
      });
      const calculated = calculateLines(sources, currency, input.discounts ?? []);
      const invoiceDate = input.invoiceDate ?? new Date();
      const dueDate = input.dueDate ?? dueDateFromTerms(invoiceDate, customer.paymentTermsDays > 0 ? customer.paymentTermsDays : settings.defaultPaymentTermsDays);
      const companyDetailsSnapshot = {
        companyName: settings.companyName, address: settings.address, city: settings.city, state: settings.state,
        country: settings.country, postalCode: settings.postalCode, email: settings.email, phone: settings.phone,
        taxRegistrationNumber: settings.taxRegistrationNumber,
      };
      const billingAddressSnapshot = {
        customerCode: customer.code, name: customer.name, companyName: customer.companyName,
        contactPerson: customer.contactPerson, email: customer.email, phone: customer.phone,
        address: customer.address, city: customer.city, state: customer.state, country: customer.country,
        postalCode: customer.postalCode, taxRegistrationNumber: customer.taxRegistrationNumber,
      };
      const created = await Invoice.create({
        invoiceNumber: makeInvoiceNumber(settings.invoicePrefix),
        salesOrderId: shipment.salesOrderId,
        salesShipmentId: shipment.id,
        customerId: customer.id,
        invoiceDate,
        dueDate,
        currency,
        ...calculated.totals,
        paidAmount: formatCurrencyAmount(0n, currency),
        balanceAmount: calculated.totals.totalAmount,
        status: InvoiceStatus.Draft,
        notes: input.notes ?? null,
        billingAddressSnapshot,
        companyDetailsSnapshot,
        createdBy,
        issuedAt: null,
      }, { transaction });
      await InvoiceItem.bulkCreate(calculated.lines.map((line) => ({
        invoiceId: created.id,
        salesShipmentItemId: line.salesShipmentItemId,
        taxRateId: line.taxRateId,
        productId: line.productId,
        productNameSnapshot: line.productName,
        productCodeSnapshot: line.productCode,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountType: line.discountType,
        discountAmount: line.discountAmount,
        taxableAmount: line.taxableAmount,
        taxRate: line.taxRate,
        taxNameSnapshot: line.taxName,
        taxAmount: line.taxAmount,
        lineTotal: line.lineTotal,
      })), { transaction });
      await recordAuditLog({ userId: createdBy, action: 'CREATE', entityType: 'invoice', entityId: created.id, newValues: { invoiceNumber: created.invoiceNumber, salesOrderId: created.salesOrderId, customerId: created.customerId, status: created.status, currency: created.currency, totalAmount: created.totalAmount } }, transaction);
      await recordOutboxEvent('INVOICE_CHANGED', 'invoice', created.id, { invoiceId: created.id }, transaction);
      return findInvoice(created.id, transaction);
    });
    return publicInvoice(invoice);
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new InvoiceError(409, 'An invoice already exists for this shipment');
    if (error instanceof BillingSettingsError) throw new InvoiceError(error.statusCode, error.message);
    throw error;
  }
};

export const listInvoices = async (query: InvoiceListQuery) => {
  const filters: WhereOptions[] = [];
  if (query.customerId) filters.push({ customerId: query.customerId });
  if (query.status) filters.push({ status: query.status });
  if (query.dateFrom || query.dateTo) {
    const range: Record<PropertyKey, Date> = {};
    if (query.dateFrom) range[Op.gte] = query.dateFrom;
    if (query.dateTo) range[Op.lte] = query.dateTo;
    filters.push({ invoiceDate: range });
  }
  if (query.search) {
    const value = query.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
    filters.push(sqlWhere(fn('LOWER', col('invoice_number')), { [Op.like]: `%${value}%` }));
  }
  if (query.overdue !== undefined) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const predicate: WhereOptions = { [Op.and]: [
      { status: { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid] } },
      { dueDate: { [Op.lt]: today } },
      { balanceAmount: { [Op.gt]: '0' } },
    ] };
    filters.push(query.overdue ? predicate : { [Op.not]: predicate });
  }
  const result = await Invoice.findAndCountAll({
    where: filters.length ? { [Op.and]: filters } : {},
    include: [{ model: Customer, as: 'customer', attributes: ['id', 'code', 'name', 'companyName'] }],
    distinct: true, order: [['invoiceDate', 'DESC'], ['id', 'ASC']],
    limit: query.pageSize, offset: (query.page - 1) * query.pageSize,
  });
  return { invoices: result.rows.map(publicInvoice), pagination: { page: query.page, pageSize: query.pageSize, total: result.count, totalPages: Math.ceil(result.count / query.pageSize) } };
};

export const getInvoice = async (id: string) => publicInvoice(await findInvoice(id));

export const updateInvoice = async (id: string, input: UpdateInvoiceInput) => sequelize.transaction(async (transaction) => {
  const invoice = await Invoice.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!invoice) throw new InvoiceError(404, 'Invoice not found');
  if (invoice.status !== InvoiceStatus.Draft) throw new InvoiceError(409, 'Only draft invoices can be edited');
  const previousValues = { invoiceDate: invoice.invoiceDate, dueDate: invoice.dueDate, notes: invoice.notes, totalAmount: invoice.totalAmount, balanceAmount: invoice.balanceAmount };
  const values: Record<string, unknown> = {};
  if (input.invoiceDate) values.invoiceDate = input.invoiceDate;
  if (input.dueDate) values.dueDate = input.dueDate;
  if (input.notes !== undefined) values.notes = input.notes;
  if (input.discounts) {
    const items = await InvoiceItem.findAll({ where: { invoiceId: id }, order: [['salesShipmentItemId', 'ASC']], transaction, lock: transaction.LOCK.UPDATE });
    const sources: InvoiceLineCalculationInput[] = items.map((item) => ({
      salesShipmentItemId: item.salesShipmentItemId, productId: item.productId,
      productName: item.productNameSnapshot, productCode: item.productCodeSnapshot,
      taxRateId: item.taxRateId, taxName: item.taxNameSnapshot, taxRate: String(item.taxRate),
      quantity: item.quantity, unitPrice: String(item.unitPrice),
    }));
    const calculated = calculateLines(sources, invoice.currency, input.discounts);
    for (let i = 0; i < items.length; i += 1) {
      await items[i].update({
        discountType: calculated.lines[i].discountType,
        discountAmount: calculated.lines[i].discountAmount,
        taxableAmount: calculated.lines[i].taxableAmount,
        taxAmount: calculated.lines[i].taxAmount,
        lineTotal: calculated.lines[i].lineTotal,
      }, { transaction });
    }
    Object.assign(values, calculated.totals, { balanceAmount: calculated.totals.totalAmount });
  }
  await invoice.update(values, { transaction });
  await recordAuditLog({ action: 'UPDATE', entityType: 'invoice', entityId: invoice.id, previousValues, newValues: values }, transaction);
  await recordOutboxEvent('INVOICE_CHANGED', 'invoice', invoice.id, { invoiceId: invoice.id }, transaction);
  return publicInvoice(await findInvoice(id, transaction));
});

export const issueInvoice = async (id: string) => sequelize.transaction(async (transaction) => {
  const invoice = await Invoice.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!invoice) throw new InvoiceError(404, 'Invoice not found');
  if (invoice.status !== InvoiceStatus.Draft) throw new InvoiceError(409, 'Only draft invoices can be issued');
  let initialStatus = InvoiceStatus.Issued;
  try {
    if (parsePersistedCurrencyAmount(String(invoice.totalAmount), invoice.currency) === 0n) initialStatus = InvoiceStatus.Paid;
  } catch (error) { throw new InvoiceError(400, (error as Error).message); }
  await invoice.update({ status: initialStatus, issuedAt: new Date() }, { transaction });
  await recordAuditLog({ action: 'ISSUE', entityType: 'invoice', entityId: invoice.id, previousValues: { status: InvoiceStatus.Draft }, newValues: { status: initialStatus, issuedAt: invoice.issuedAt } }, transaction);
  await recordOutboxEvent('INVOICE_CHANGED', 'invoice', invoice.id, { invoiceId: invoice.id }, transaction);
  return publicInvoice(await findInvoice(id, transaction));
});

export const cancelInvoice = async (id: string) => sequelize.transaction(async (transaction) => {
  const invoice = await Invoice.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!invoice) throw new InvoiceError(404, 'Invoice not found');
  if (invoice.status !== InvoiceStatus.Draft) throw new InvoiceError(409, 'Only draft invoices can be cancelled');
  await invoice.update({ status: InvoiceStatus.Cancelled }, { transaction });
  await recordAuditLog({ action: 'CANCEL', entityType: 'invoice', entityId: invoice.id, previousValues: { status: InvoiceStatus.Draft }, newValues: { status: InvoiceStatus.Cancelled } }, transaction);
  await recordOutboxEvent('INVOICE_CHANGED', 'invoice', invoice.id, { invoiceId: invoice.id }, transaction);
  return publicInvoice(await findInvoice(id, transaction));
});

const paymentHash = (invoiceId: string, input: RecordPaymentInput) => createHash('sha256').update(JSON.stringify({
  invoiceId, amount: input.amount, currency: input.currency.toUpperCase(),
  paymentDate: input.paymentDate?.toISOString() ?? null, paymentMethod: input.paymentMethod,
  referenceNumber: input.referenceNumber ?? null, notes: input.notes ?? null,
})).digest('hex');
const findPaymentByKey = (key: string, transaction?: Transaction) => InvoicePayment.findOne({
  where: { idempotencyKey: key }, transaction,
  ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}),
});

export const recordInvoicePayment = async (invoiceId: string, input: RecordPaymentInput, recordedBy: string, idempotencyKey: string) => {
  if (typeof idempotencyKey !== 'string' || !/^[\w.:/-]{8,128}$/.test(idempotencyKey.trim())) {
    throw new InvoiceError(400, 'A valid Idempotency-Key header is required');
  }
  let currency: string;
  let amount: bigint;
  try {
    currency = normalizeCurrency(input.currency);
    amount = parseCurrencyAmount(input.amount, currency);
  } catch (error) {
    throw new InvoiceError(400, (error as Error).message);
  }
  if (amount <= 0n) throw new InvoiceError(400, 'Payment amount must be greater than zero');

  const requestHash = paymentHash(invoiceId, input);
  const prior = await findPaymentByKey(idempotencyKey);
  if (prior) {
    if (prior.requestHash !== requestHash) throw new InvoiceError(409, 'Idempotency-Key was already used for a different payment');
    return publicPayment(prior);
  }
  try {
    return await sequelize.transaction(async (transaction) => {
      const invoice = await Invoice.findByPk(invoiceId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!invoice) throw new InvoiceError(404, 'Invoice not found');
      const existing = await findPaymentByKey(idempotencyKey, transaction);
      if (existing) {
        if (existing.requestHash !== requestHash) throw new InvoiceError(409, 'Idempotency-Key was already used for a different payment');
        return publicPayment(existing);
      }
      if (![InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid].includes(invoice.status)) {
        throw new InvoiceError(409, 'Payments can only be recorded for issued invoices with an outstanding balance');
      }
      if (currency !== invoice.currency) throw new InvoiceError(400, 'Payment currency must match invoice currency');
      const balance = parsePersistedCurrencyAmount(String(invoice.balanceAmount), currency);
      if (amount > balance) throw new InvoiceError(409, 'Payment exceeds the outstanding invoice balance');
      const paid = parsePersistedCurrencyAmount(String(invoice.paidAmount), currency) + amount;
      const remaining = balance - amount;
      const previousPaymentState = { paidAmount: invoice.paidAmount, balanceAmount: invoice.balanceAmount, status: invoice.status };
      const payment = await InvoicePayment.create({
        paymentNumber: `PAY-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID()}`,
        invoiceId, amount: formatCurrencyAmount(amount, currency), currency,
        paymentDate: input.paymentDate ?? new Date(), paymentMethod: input.paymentMethod as PaymentMethod,
        referenceNumber: input.referenceNumber ?? null, idempotencyKey, requestHash,
        notes: input.notes ?? null, recordedBy, createdAt: new Date(),
      }, { transaction });
      await invoice.update({
        paidAmount: formatCurrencyAmount(paid, currency),
        balanceAmount: formatCurrencyAmount(remaining, currency),
        status: remaining === 0n ? InvoiceStatus.Paid : InvoiceStatus.PartiallyPaid,
      }, { transaction });
      await recordAuditLog({ userId: recordedBy, action: 'RECORD_PAYMENT', entityType: 'invoice', entityId: invoice.id, previousValues: previousPaymentState, newValues: { paymentId: payment.id, amount: payment.amount, currency: payment.currency, paidAmount: invoice.paidAmount, balanceAmount: invoice.balanceAmount, status: invoice.status } }, transaction);
      await recordOutboxEvent('INVOICE_CHANGED', 'invoice', invoice.id, { invoiceId: invoice.id, paymentId: payment.id }, transaction);
      return publicPayment(payment);
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      const existing = await findPaymentByKey(idempotencyKey);
      if (existing) {
        if (existing.requestHash !== requestHash) throw new InvoiceError(409, 'Idempotency-Key was already used for a different payment');
        return publicPayment(existing);
      }
      throw new InvoiceError(409, 'Payment number or idempotency key conflicts with an existing payment');
    }
    throw error;
  }
};

export const listInvoicePayments = async (invoiceId: string, page: number, pageSize: number) => {
  if (!(await Invoice.findByPk(invoiceId, { attributes: ['id'] }))) throw new InvoiceError(404, 'Invoice not found');
  const result = await InvoicePayment.findAndCountAll({
    where: { invoiceId }, order: [['paymentDate', 'DESC'], ['id', 'ASC']],
    limit: pageSize, offset: (page - 1) * pageSize,
  });
  return { payments: result.rows.map(publicPayment), pagination: { page, pageSize, total: result.count, totalPages: Math.ceil(result.count / pageSize) } };
};

export const listAllInvoicePayments = async (query: InvoicePaymentListQuery) => {
  const filters: WhereOptions[] = [];
  if (query.invoiceId) filters.push({ invoiceId: query.invoiceId });
  if (query.dateFrom || query.dateTo) {
    const range: Record<PropertyKey, Date> = {};
    if (query.dateFrom) range[Op.gte] = query.dateFrom;
    if (query.dateTo) range[Op.lte] = query.dateTo;
    filters.push({ paymentDate: range });
  }
  const invoiceInclude = {
    model: Invoice, as: 'invoice',
    where: query.customerId ? { customerId: query.customerId } : undefined,
    required: Boolean(query.customerId),
    attributes: ['id', 'invoiceNumber', 'customerId', 'currency', 'totalAmount'],
  };
  const result = await InvoicePayment.findAndCountAll({
    where: filters.length ? { [Op.and]: filters } : {}, include: [invoiceInclude], distinct: true,
    order: [['paymentDate', 'DESC'], ['id', 'ASC']], limit: query.pageSize, offset: (query.page - 1) * query.pageSize,
  });
  return { payments: result.rows.map((payment) => ({ ...publicPayment(payment), invoice: payment.invoice ? { id: payment.invoice.id, invoiceNumber: payment.invoice.invoiceNumber, customerId: payment.invoice.customerId, currency: payment.invoice.currency, totalAmount: formatPersistedCurrencyAmount(String(payment.invoice.totalAmount), payment.invoice.currency) } : undefined })), pagination: { page: query.page, pageSize: query.pageSize, total: result.count, totalPages: Math.ceil(result.count / query.pageSize) } };
};

export const getInvoicePayment = async (id: string) => {
  const payment = await InvoicePayment.findByPk(id, { include: [{ model: Invoice, as: 'invoice' }] });
  if (!payment) throw new InvoiceError(404, 'Invoice payment not found');
  return { ...publicPayment(payment), invoice: payment.invoice ? { id: payment.invoice.id, invoiceNumber: payment.invoice.invoiceNumber, currency: payment.invoice.currency, totalAmount: formatPersistedCurrencyAmount(String(payment.invoice.totalAmount), payment.invoice.currency) } : undefined };
};

export const currencyMinorDigits = currencyPrecision;
