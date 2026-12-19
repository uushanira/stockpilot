import { z } from 'zod';

const idSchema = z.string().uuid();
const positiveQuantity = z.number().int().min(1).max(2_147_483_647);
const quantitySchema = z.number().int().min(0).max(2_147_483_647);
const referenceNumber = z.string().trim().min(1).max(100).optional();
const notes = z.string().trim().max(5000).nullable().optional();

export const createInventorySchema = z.object({
  productId: idSchema,
  warehouseId: idSchema,
  reorderLevel: quantitySchema.default(0),
}).strict();

export const updateReorderLevelSchema = z.object({ reorderLevel: quantitySchema }).strict();

export const inventoryListQuerySchema = z.object({
  productId: idSchema.optional(),
  warehouseId: idSchema.optional(),
  search: z.string().trim().max(160).optional(),
  lowStock: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const stockMovementListQuerySchema = z.object({
  inventoryId: idSchema.optional(),
  productId: idSchema.optional(),
  warehouseId: idSchema.optional(),
  movementType: z.enum(['STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'TRANSFER_IN', 'TRANSFER_OUT']).optional(),
  performedBy: idSchema.optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const stockChangeSchema = z.object({
  inventoryId: idSchema,
  quantity: positiveQuantity,
  referenceNumber,
  notes,
}).strict();

export const stockAdjustmentSchema = z.object({
  inventoryId: idSchema,
  newQuantity: quantitySchema,
  reason: z.string().trim().min(1).max(1000),
  referenceNumber,
}).strict();

export const stockTransferSchema = z.object({
  productId: idSchema,
  sourceWarehouseId: idSchema,
  destinationWarehouseId: idSchema,
  quantity: positiveQuantity,
  referenceNumber,
  notes,
}).strict().refine((value) => value.sourceWarehouseId !== value.destinationWarehouseId, {
  path: ['destinationWarehouseId'],
  message: 'Source and destination warehouses must be different',
});

export type InventoryListQuery = z.infer<typeof inventoryListQuerySchema>;
export type StockMovementListQuery = z.infer<typeof stockMovementListQuerySchema>;
export type StockChangeInput = z.infer<typeof stockChangeSchema>;
export type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;
export type StockTransferInput = z.infer<typeof stockTransferSchema>;
