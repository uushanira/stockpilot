import { z } from 'zod';
import { PurchaseOrderStatus } from '../models/purchase-order';

const uuid = z.string().uuid();
const quantity = z.number().int().min(1).max(2_147_483_647);
const price = z.string().trim()
  .regex(/^\d{1,13}(?:\.\d{1,2})?$/, 'Use a non-negative decimal with up to 13 whole and 2 fractional digits')
  .transform((value) => {
    const [whole, fraction = ''] = value.split('.');
    return `${whole}.${fraction.padEnd(2, '0')}`;
  });
const notes = z.string().trim().max(10_000).nullable().optional();
const dateRange = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict().refine(
  (value) => { const range = value as { dateFrom?: Date; dateTo?: Date }; return !range.dateFrom || !range.dateTo || range.dateFrom <= range.dateTo; },
  { path: ['dateTo'], message: 'dateTo must be on or after dateFrom' },
);

export const purchaseOrderItemInputSchema = z.object({
  productId: uuid,
  orderedQuantity: quantity,
  unitPrice: price,
}).strict();

const purchaseOrderItemsSchema = z.array(purchaseOrderItemInputSchema).min(1).superRefine((items, context) => {
  const productIds = new Set<string>();
  items.forEach((item, index) => {
    if (productIds.has(item.productId)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: [index, 'productId'], message: 'A product may appear only once per purchase order' });
    }
    productIds.add(item.productId);
  });
});

const purchaseOrderFields = {
  supplierId: uuid,
  warehouseId: uuid,
  orderDate: z.coerce.date().optional(),
  expectedDeliveryDate: z.coerce.date().nullable().optional(),
  notes,
  items: purchaseOrderItemsSchema,
};

export const createPurchaseOrderSchema = z.object(purchaseOrderFields).strict();
export const updatePurchaseOrderSchema = z.object(purchaseOrderFields).partial().strict().refine(
  (value) => Object.keys(value).length > 0,
  'At least one field is required',
);

export const purchaseOrderListQuerySchema = dateRange({
  search: z.string().trim().max(160).optional(),
  supplierId: uuid.optional(),
  warehouseId: uuid.optional(),
  status: z.nativeEnum(PurchaseOrderStatus).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const receiptItemInputSchema = z.object({
  purchaseOrderItemId: uuid,
  receivedQuantity: quantity,
}).strict();

export const createGoodsReceiptSchema = z.object({
  receivedDate: z.coerce.date().optional(),
  notes,
  items: z.array(receiptItemInputSchema).min(1).superRefine((items, context) => {
    const itemIds = new Set<string>();
    items.forEach((item, index) => {
      if (itemIds.has(item.purchaseOrderItemId)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: [index, 'purchaseOrderItemId'], message: 'A purchase order item may appear only once per receipt' });
      }
      itemIds.add(item.purchaseOrderItemId);
    });
  }),
}).strict();

export const goodsReceiptListQuerySchema = dateRange({
  search: z.string().trim().max(160).optional(),
  purchaseOrderId: uuid.optional(),
  supplierId: uuid.optional(),
  warehouseId: uuid.optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const idempotencyKeySchema = z.string().trim().min(8).max(128).regex(/^[\w.:/-]+$/, 'Invalid Idempotency-Key header');

export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;
export type PurchaseOrderListQuery = z.infer<typeof purchaseOrderListQuerySchema>;
export type CreateGoodsReceiptInput = z.infer<typeof createGoodsReceiptSchema>;
export type GoodsReceiptListQuery = z.infer<typeof goodsReceiptListQuerySchema>;
