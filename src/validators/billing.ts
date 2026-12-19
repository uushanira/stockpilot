import { z } from 'zod';
import { InvoiceDiscountType } from '../models/invoice-item';
import { InvoiceStatus } from '../models/invoice';
import { PaymentMethod } from '../models/invoice-payment';
import { normalizeCurrency, parseCurrencyAmount } from '../services/currency-money';

const uuid = z.string().uuid();
const text = (max: number) => z.string().trim().max(max).nullable().optional();
const dateRange = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict().refine(
  (value) => { const range = value as { dateFrom?: Date; dateTo?: Date }; return !range.dateFrom || !range.dateTo || range.dateFrom <= range.dateTo; },
  { path: ['dateTo'], message: 'dateTo must be on or after dateFrom' },
);

export const companySettingsPatchSchema = z.object({
  companyName: z.string().trim().min(1).max(160).optional(),
  address: text(255), city: text(120), state: text(120), country: text(120), postalCode: text(32),
  email: z.string().trim().email().max(254).nullable().optional(), phone: text(40),
  taxRegistrationNumber: text(100), currency: z.string().trim().length(3).toUpperCase().optional(),
  invoicePrefix: z.string().trim().min(1).max(16).optional(),
  defaultPaymentTermsDays: z.number().int().min(0).max(3650).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const taxRateCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  rate: z.string().trim().regex(/^\d{1,3}(?:\.\d{1,4})?$/).transform((value) => {
    const [whole, fraction = ''] = value.split('.');
    return `${whole}.${fraction.padEnd(4, '0')}`;
  }),
  description: text(5000),
  isActive: z.boolean().optional(),
}).strict();

export const taxRatePatchSchema = taxRateCreateSchema.partial().strict().refine(
  (value) => Object.keys(value).length > 0,
  'At least one field is required',
);
export const taxRateListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const lineDiscountSchema = z.object({
  salesShipmentItemId: uuid,
  discountType: z.nativeEnum(InvoiceDiscountType),
  discountValue: z.string().trim().regex(/^\d{1,12}(?:\.\d{1,4})?$/),
}).strict();

const invoiceDiscountsSchema = z.array(lineDiscountSchema).optional();
export const createInvoiceSchema = z.object({
  salesShipmentId: uuid,
  invoiceDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  notes: text(10_000),
  discounts: invoiceDiscountsSchema,
}).strict().superRefine((value, context) => {
  const ids = new Set<string>();
  value.discounts?.forEach((discount, index) => {
    if (ids.has(discount.salesShipmentItemId)) context.addIssue({ code: z.ZodIssueCode.custom, path: ['discounts', index, 'salesShipmentItemId'], message: 'A shipment item may have only one discount entry' });
    ids.add(discount.salesShipmentItemId);
  });
});

export const updateInvoiceSchema = z.object({
  invoiceDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  notes: text(10_000),
  discounts: invoiceDiscountsSchema,
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const invoiceListQuerySchema = dateRange({
  search: z.string().trim().max(160).optional(),
  customerId: uuid.optional(),
  status: z.nativeEnum(InvoiceStatus).optional(),
  overdue: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  dateFrom: z.coerce.date().optional(), dateTo: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const recordPaymentSchema = z.object({
  amount: z.string().trim().regex(/^\d{1,12}(?:\.\d{1,3})?$/),
  currency: z.string().trim().length(3).toUpperCase(),
  paymentDate: z.coerce.date().optional(),
  paymentMethod: z.nativeEnum(PaymentMethod),
  referenceNumber: z.string().trim().max(120).nullable().optional(),
  notes: text(5000),
}).strict().superRefine((value, context) => {
  try {
    const currency = normalizeCurrency(value.currency);
    if (parseCurrencyAmount(value.amount, currency) <= 0n) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['amount'], message: 'Payment amount must be greater than zero' });
    }
  } catch (error) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['amount'], message: (error as Error).message });
  }
});

export const invoicePaymentListQuerySchema = z.object({
  invoiceId: uuid.optional(),
  customerId: uuid.optional(),
  dateFrom: z.coerce.date().optional(), dateTo: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).strict().refine((value) => !value.dateFrom || !value.dateTo || value.dateFrom <= value.dateTo, {
  path: ['dateTo'], message: 'dateTo must be on or after dateFrom',
});

export const idempotencyKeySchema = z.string().trim().min(8).max(128).regex(/^[\w.:/-]+$/, 'Invalid Idempotency-Key header');

export type CompanySettingsPatch = z.infer<typeof companySettingsPatchSchema>;
export type TaxRateCreateInput = z.infer<typeof taxRateCreateSchema>;
export type TaxRatePatchInput = z.infer<typeof taxRatePatchSchema>;
export type TaxRateListQuery = z.infer<typeof taxRateListQuerySchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type UpdateInvoiceInput = z.infer<typeof updateInvoiceSchema>;
export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type InvoicePaymentListQuery = z.infer<typeof invoicePaymentListQuerySchema>;
