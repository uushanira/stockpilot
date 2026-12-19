import { z } from 'zod';
import { SalesOrderStatus } from '../models/sales-order';

const uuid = z.string().uuid();
const quantity = z.number().int().min(1).max(2_147_483_647);
const price = z.string().trim()
  .regex(/^\d{1,13}(?:\.\d{1,2})?$/, 'Use a non-negative decimal with up to 13 whole and 2 fractional digits')
  .transform((value) => {
    const [whole, fraction = ''] = value.split('.');
    return `${whole}.${fraction.padEnd(2, '0')}`;
  });
const notes = z.string().trim().max(10_000).nullable().optional();
const withDateRange = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict().refine(
  (value) => { const range = value as { dateFrom?: Date; dateTo?: Date }; return !range.dateFrom || !range.dateTo || range.dateFrom <= range.dateTo; },
  { path: ['dateTo'], message: 'dateTo must be on or after dateFrom' },
);

export const salesOrderItemInputSchema = z.object({ productId: uuid, orderedQuantity: quantity, unitPrice: price }).strict();
const salesOrderItems = z.array(salesOrderItemInputSchema).min(1).superRefine((items, context) => {
  const productIds = new Set<string>();
  items.forEach((item, index) => {
    if (productIds.has(item.productId)) context.addIssue({ code: z.ZodIssueCode.custom, path: [index, 'productId'], message: 'A product may appear only once per sales order' });
    productIds.add(item.productId);
  });
});

const salesOrderFields = {
  customerId: uuid,
  warehouseId: uuid,
  orderDate: z.coerce.date().optional(),
  expectedDeliveryDate: z.coerce.date().nullable().optional(),
  notes,
  items: salesOrderItems,
};

export const createSalesOrderSchema = z.object(salesOrderFields).strict();
export const updateSalesOrderSchema = z.object(salesOrderFields).partial().strict().refine(
  (value) => Object.keys(value).length > 0,
  'At least one field is required',
);

export const salesOrderListQuerySchema = withDateRange({
  search: z.string().trim().max(160).optional(),
  customerId: uuid.optional(),
  warehouseId: uuid.optional(),
  status: z.nativeEnum(SalesOrderStatus).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const shipmentItemInputSchema = z.object({ salesOrderItemId: uuid, shippedQuantity: quantity }).strict();
export const createSalesShipmentSchema = z.object({
  shippedDate: z.coerce.date().optional(),
  notes,
  items: z.array(shipmentItemInputSchema).min(1).superRefine((items, context) => {
    const ids = new Set<string>();
    items.forEach((item, index) => {
      if (ids.has(item.salesOrderItemId)) context.addIssue({ code: z.ZodIssueCode.custom, path: [index, 'salesOrderItemId'], message: 'A sales order item may appear only once per shipment' });
      ids.add(item.salesOrderItemId);
    });
  }),
}).strict();

export const salesShipmentListQuerySchema = withDateRange({
  search: z.string().trim().max(160).optional(),
  salesOrderId: uuid.optional(),
  customerId: uuid.optional(),
  warehouseId: uuid.optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateSalesOrderInput = z.infer<typeof createSalesOrderSchema>;
export type UpdateSalesOrderInput = z.infer<typeof updateSalesOrderSchema>;
export type SalesOrderListQuery = z.infer<typeof salesOrderListQuerySchema>;
export type CreateSalesShipmentInput = z.infer<typeof createSalesShipmentSchema>;
export type SalesShipmentListQuery = z.infer<typeof salesShipmentListQuerySchema>;
