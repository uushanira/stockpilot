import { z } from 'zod';
export const notificationQuerySchema = z.object({ page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().positive().max(100).default(20), type: z.string().optional(), read: z.enum(['true', 'false']).optional(), startDate: z.string().datetime().optional(), endDate: z.string().datetime().optional() }).refine((v) => !v.startDate || !v.endDate || new Date(v.startDate) <= new Date(v.endDate), { message: 'startDate must be before endDate' });
export const preferenceSchema = z.object({ preferences: z.array(z.object({ notificationType: z.string().min(1).max(64), emailEnabled: z.boolean(), inAppEnabled: z.boolean() })).max(50) });
const uuid = z.string().uuid();
export const reportQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().positive().max(10000).default(20),
  startDate: z.string().datetime().optional(), endDate: z.string().datetime().optional(), format: z.enum(['json', 'csv']).default('json'),
  productId: uuid.optional(), categoryId: uuid.optional(), warehouseId: uuid.optional(), supplierId: uuid.optional(), customerId: uuid.optional(),
  purchaseOrderStatus: z.string().max(32).optional(), salesOrderStatus: z.string().max(32).optional(), invoiceStatus: z.string().max(32).optional(),
  status: z.string().max(32).optional(), paymentMethod: z.string().max(32).optional(), currency: z.string().length(3).transform((v) => v.toUpperCase()).optional(),
  search: z.string().trim().max(160).optional(),
}).strict().refine((v) => !v.startDate || !v.endDate || new Date(v.startDate) <= new Date(v.endDate), { message: 'startDate must be before endDate' });

export const dashboardQuerySchema = z.object({
  startDate: z.string().datetime().optional(), endDate: z.string().datetime().optional(), warehouseId: uuid.optional(),
  currency: z.string().length(3).transform((v) => v.toUpperCase()).optional(), groupBy: z.enum(['daily', 'monthly']).default('daily'),
}).strict().refine((v) => !v.startDate || !v.endDate || new Date(v.startDate) <= new Date(v.endDate), { message: 'startDate must be before endDate' });

export const auditLogQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().positive().max(100).default(20),
  userId: uuid.optional(), action: z.string().max(100).optional(), entityType: z.string().max(64).optional(), entityId: uuid.optional(),
  startDate: z.string().datetime().optional(), endDate: z.string().datetime().optional(),
}).strict().refine((v) => !v.startDate || !v.endDate || new Date(v.startDate) <= new Date(v.endDate), { message: 'startDate must be before endDate' });
