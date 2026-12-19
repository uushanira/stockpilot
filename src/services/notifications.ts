import { Op, Transaction } from 'sequelize';
import { sequelize } from '../config/database';
import { env } from '../config/env';
import { Invoice, InvoiceStatus, Inventory, Notification, NotificationDelivery, NotificationPreference, User, Product, Warehouse, Customer } from '../models';
import { UserRole } from '../models/user-role';
import { OutboxEvent } from '../models/phase8';
import { normalizeCurrency, parsePersistedCurrencyAmount } from './currency-money';
import { sendEmail } from './email';
import { getQueue, initializeQueues } from './queues';

const LOW_STOCK = 'LOW_STOCK';
const LOW_STOCK_RECOVERED = 'LOW_STOCK_RECOVERED';
const OVERDUE_INVOICE = 'OVERDUE_INVOICE';
const dedupeKey = (type: string, entityId: string, cycle: number) => `${type.toLowerCase()}:${entityId}:${cycle}`;

const createNotice = async (input: {
  user: User; type: string; title: string; message: string; entityType: string; entityId: string; deduplicationKey: string;
}, transaction: Transaction): Promise<void> => {
  const preference = await NotificationPreference.findOne({ where: { userId: input.user.id, notificationType: input.type }, transaction });
  const inAppEnabled = preference?.inAppEnabled ?? true;
  const emailEnabled = (preference?.emailEnabled ?? false) && (env.EMAIL_ENABLED || env.NODE_ENV !== 'production');
  if (!inAppEnabled && !emailEnabled) return;
  const inAppKey = `${input.deduplicationKey}:${input.user.id}`;
  const emailDedupe = `${input.deduplicationKey}:${input.user.id}:email`;
  const [existingInApp, existingEmail] = await Promise.all([
    NotificationDelivery.findOne({ where: { deduplicationKey: inAppKey, channel: 'IN_APP' }, transaction }),
    NotificationDelivery.findOne({ where: { deduplicationKey: emailDedupe, channel: 'EMAIL' }, transaction }),
  ]);
  let notification = existingInApp
    ? await Notification.findByPk(existingInApp.notificationId, { transaction })
    : existingEmail ? await Notification.findByPk(existingEmail.notificationId, { transaction }) : null;
  if (!notification) notification = await Notification.create({ userId: input.user.id, type: input.type, title: input.title, message: input.message, entityType: input.entityType, entityId: input.entityId }, { transaction });
  if (inAppEnabled && !existingInApp) {
    await NotificationDelivery.create({ notificationId: notification.id, channel: 'IN_APP', recipient: input.user.email, status: 'SENT', attempts: 1, sentAt: new Date(), deduplicationKey: inAppKey }, { transaction });
  }
  if (emailEnabled && !existingEmail) {
    const emailDelivery = await NotificationDelivery.create({ notificationId: notification.id, channel: 'EMAIL', recipient: input.user.email, status: 'PENDING', attempts: 0, deduplicationKey: emailDedupe }, { transaction });
    await OutboxEvent.create({ eventType: 'EMAIL_DELIVERY', aggregateType: 'notification_delivery', aggregateId: emailDelivery.id, payload: { deliveryId: emailDelivery.id } }, { transaction });
  }
};

export const reconcileLowStockInventory = async (inventoryId: string): Promise<void> => sequelize.transaction(async (transaction) => {
  const row = await Inventory.findByPk(inventoryId, { transaction, lock: transaction.LOCK.UPDATE, include: [{ model: Product, as: 'product' }, { model: Warehouse, as: 'warehouse' }] });
  if (!row) return;
  const lastState = await Notification.findOne({ where: { entityType: 'inventory', entityId: row.id, type: { [Op.in]: [LOW_STOCK, LOW_STOCK_RECOVERED] } }, order: [['createdAt', 'DESC'], ['id', 'DESC']], transaction });
  const low = row.quantity <= row.reorderLevel;
  if (low && lastState?.type === LOW_STOCK) return;
  if (!low && lastState?.type !== LOW_STOCK) return;
  const recipients = await User.findAll({ where: { role: { [Op.in]: [UserRole.Admin, UserRole.Manager] } }, order: [['id', 'ASC']], transaction });
  if (low) {
    const cycle = await Notification.count({ where: { entityType: 'inventory', entityId: row.id, type: LOW_STOCK }, transaction }) + 1;
    const message = `${row.product?.name ?? 'Product'} (${row.product?.sku ?? ''}) at ${row.warehouse?.name ?? 'warehouse'}: physical ${row.quantity}, reserved ${row.reservedQuantity}, available ${row.quantity - row.reservedQuantity}, reorder level ${row.reorderLevel}.`;
    for (const user of recipients) await createNotice({ user, type: LOW_STOCK, title: `Low stock: ${row.product?.name ?? 'Product'}`, message, entityType: 'inventory', entityId: row.id, deduplicationKey: dedupeKey('low-stock', row.id, cycle) }, transaction);
  } else {
    const cycle = await Notification.count({ where: { entityType: 'inventory', entityId: row.id, type: LOW_STOCK }, transaction });
    const message = `${row.product?.name ?? 'Product'} at ${row.warehouse?.name ?? 'warehouse'} has recovered above its reorder level (available ${row.quantity - row.reservedQuantity}; reorder level ${row.reorderLevel}).`;
    for (const user of recipients) await createNotice({ user, type: LOW_STOCK_RECOVERED, title: `Stock recovered: ${row.product?.name ?? 'Product'}`, message, entityType: 'inventory', entityId: row.id, deduplicationKey: dedupeKey('low-stock-recovered', row.id, cycle) }, transaction);
  }
});

export const reconcileAllLowStock = async (): Promise<void> => {
  const ids = await Inventory.findAll({ attributes: ['id'], order: [['id', 'ASC']], raw: true }) as Array<{ id: string }>;
  for (const { id } of ids) await reconcileLowStockInventory(id);
};

export const createOverdueInvoiceReminders = async (intervalDays: number): Promise<number> => {
  const now = new Date();
  const candidates = await Invoice.findAll({ where: { status: { [Op.in]: [InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid] }, dueDate: { [Op.lt]: now }, balanceAmount: { [Op.gt]: '0' } }, attributes: ['id'], order: [['dueDate', 'ASC'], ['id', 'ASC']] });
  let created = 0;
  for (const candidate of candidates) {
    const didCreate = await sequelize.transaction(async (transaction) => {
      const invoice = await Invoice.findByPk(candidate.id, { transaction, lock: transaction.LOCK.UPDATE, include: [{ model: Customer, as: 'customer' }] });
      if (!invoice || ![InvoiceStatus.Issued, InvoiceStatus.PartiallyPaid].includes(invoice.status) || parsePersistedCurrencyAmount(String(invoice.balanceAmount), normalizeCurrency(invoice.currency)) <= 0n || invoice.dueDate >= now) return false;
      const overdueDays = Math.floor((now.getTime() - invoice.dueDate.getTime()) / 86_400_000);
      const cycle = Math.floor(overdueDays / Math.max(1, intervalDays));
      const key = dedupeKey('overdue-invoice', invoice.id, cycle);
      const recipients = await User.findAll({ where: { role: { [Op.in]: [UserRole.Admin, UserRole.Manager] } }, order: [['id', 'ASC']], transaction });
      const existing = await NotificationDelivery.findOne({ where: { deduplicationKey: { [Op.like]: `${key}:%` } }, transaction });
      if (existing) return false;
      const currency = normalizeCurrency(invoice.currency);
      const total = String(invoice.totalAmount); const paid = String(invoice.paidAmount); const balance = String(invoice.balanceAmount);
      const message = `Invoice ${invoice.invoiceNumber} for ${invoice.customer?.name ?? 'customer'} was due ${invoice.dueDate.toISOString().slice(0, 10)}. Total ${total} ${currency}; paid ${paid}; outstanding ${balance}; overdue ${overdueDays} days.`;
      for (const user of recipients) await createNotice({ user, type: OVERDUE_INVOICE, title: `Overdue invoice ${invoice.invoiceNumber}`, message, entityType: 'invoice', entityId: invoice.id, deduplicationKey: key }, transaction);
      return true;
    });
    if (didCreate) created++;
  }
  return created;
};

export const enqueueEmailDelivery = async (deliveryId: string): Promise<void> => {
  initializeQueues();
  const queue = getQueue('email-delivery');
  if (!queue) return;
  await queue.add('send', { deliveryId }, { jobId: deliveryId });
};

export const sendNotificationEmail = async (deliveryId: string): Promise<void> => {
  const delivery = await NotificationDelivery.findByPk(deliveryId, { include: [{ model: Notification, as: 'notification' }] });
  if (!delivery || delivery.status === 'SENT') return;
  if (env.NODE_ENV === 'production' && !env.EMAIL_ENABLED) throw new Error('Email delivery is disabled');
  const notice = delivery.notification;
  if (!notice) throw new Error('Notification delivery has no notification');
  try {
    await delivery.update({ attempts: delivery.attempts + 1 });
    await sendEmail(delivery.recipient, notice.title, notice.message, `<p>${notice.message.replace(/[&<>"']/g, (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)}</p>`);
    await delivery.update({ status: 'SENT', sentAt: new Date(), errorMessage: null });
  } catch (error) {
    await delivery.update({ status: 'FAILED', errorMessage: error instanceof Error ? error.name : 'Delivery failed' });
    throw error;
  }
};
