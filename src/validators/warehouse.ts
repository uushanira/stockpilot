import { z } from 'zod';

const codeSchema = z.string().trim().min(1).max(64)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, 'Code may contain letters, numbers, dots, underscores, and hyphens')
  .transform((value) => value.toUpperCase());
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

export const createWarehouseSchema = z.object({
  name: z.string().trim().min(1).max(160),
  code: codeSchema,
  address: optionalText(255),
  city: optionalText(120),
  state: optionalText(120),
  country: optionalText(120),
  postalCode: optionalText(32),
  description: optionalText(5000),
  isActive: z.boolean().default(true),
}).strict();

export const updateWarehouseSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  code: codeSchema.optional(),
  address: optionalText(255),
  city: optionalText(120),
  state: optionalText(120),
  country: optionalText(120),
  postalCode: optionalText(32),
  description: optionalText(5000),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const warehouseListQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
}).strict();
