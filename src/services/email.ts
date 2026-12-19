import { createRequire } from 'node:module';
import { env } from '../config/env';
const loadModule = createRequire(__filename);
export type EmailTransport = { sendMail(message: Record<string, unknown>): Promise<{ messageId?: string }> };
let transport: EmailTransport | undefined;
const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const getTransport = (): EmailTransport => {
  if (transport) return transport;
  const nodemailer = loadModule('nodemailer') as { createTransport(options: Record<string, unknown>): EmailTransport };
  if (env.EMAIL_ENABLED && env.NODE_ENV !== 'test') {
    if (!env.SMTP_HOST || !env.SMTP_FROM) throw new Error('SMTP_HOST and SMTP_FROM are required when EMAIL_ENABLED=true');
    transport = nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined });
  } else transport = nodemailer.createTransport({ jsonTransport: true });
  return transport!;
};
export const setEmailTransportForTests = (value?: EmailTransport): void => {
  if (env.NODE_ENV !== 'test') throw new Error('Email transport overrides are only available in test mode');
  transport = value;
};
export const sendEmail = async (to: string, subject: string, text: string, html: string): Promise<{ messageId?: string }> => {
  if (!env.EMAIL_ENABLED && env.NODE_ENV !== 'test') console.info(JSON.stringify({ level: 'info', component: 'email', message: 'Email captured by development transport' }));
  return getTransport().sendMail({ from: env.SMTP_FROM || 'StockPilot <no-reply@localhost>', to, subject, text, html });
};
export const lowStockEmail = (input: { product: string; code: string; warehouse: string; physical: number; reserved: number; available: number; reorderLevel: number }): { subject: string; text: string; html: string } => {
  const subject = `Low stock: ${input.product} (${input.code})`;
  const text = `${input.product} (${input.code}) at ${input.warehouse}: physical ${input.physical}, reserved ${input.reserved}, available ${input.available}, reorder level ${input.reorderLevel}.`;
  const html = `<p>${escapeHtml(input.product)} (${escapeHtml(input.code)}) at ${escapeHtml(input.warehouse)}</p><p>Physical: ${input.physical}; reserved: ${input.reserved}; available: ${input.available}; reorder level: ${input.reorderLevel}.</p>`;
  return { subject, text, html };
};
export const overdueInvoiceEmail = (input: { invoice: string; customer: string; dueDate: string; total: string; paid: string; balance: string; currency: string; daysOverdue: number }): { subject: string; text: string; html: string } => {
  const subject = `Overdue invoice ${input.invoice}`;
  const text = `${input.invoice} for ${input.customer} was due ${input.dueDate}. Total ${input.total} ${input.currency}; paid ${input.paid}; outstanding ${input.balance}; overdue ${input.daysOverdue} days.`;
  const html = `<p>Invoice ${escapeHtml(input.invoice)} for ${escapeHtml(input.customer)} was due ${escapeHtml(input.dueDate)}.</p><p>Total ${escapeHtml(input.total)} ${escapeHtml(input.currency)}; paid ${escapeHtml(input.paid)}; outstanding ${escapeHtml(input.balance)}; overdue ${input.daysOverdue} days.</p>`;
  return { subject, text, html };
};
