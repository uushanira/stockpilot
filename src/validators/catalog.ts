import { z } from 'zod';

const descriptionSchema = z.string().trim().max(5000).nullable().optional();

export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: descriptionSchema,
}).strict();

export const updateCategorySchema = createCategorySchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  'At least one field is required',
);

const decimalSchema = z.string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, 'Use a non-negative decimal with up to 10 whole and 2 fractional digits')
  .transform((value) => {
    const [whole, fraction = ''] = value.split('.');
    return `${whole}.${fraction.padEnd(2, '0')}`;
  });

const priceSchema = decimalSchema.refine((value) => !/^0+\.00$/.test(value), 'Price must be greater than zero');
const skuSchema = z.string().trim().min(1).max(64)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, 'SKU may contain letters, numbers, dots, underscores, and hyphens')
  .transform((value) => value.toUpperCase());

export const createProductSchema = z.object({
  name: z.string().trim().min(1).max(160),
  sku: skuSchema,
  description: descriptionSchema,
  categoryId: z.string().uuid(),
  taxRateId: z.string().uuid().nullable().optional(),
  price: priceSchema,
  costPrice: decimalSchema,
  reorderLevel: z.number().int().min(0).max(2_147_483_647).default(0),
  isActive: z.boolean().default(true),
}).strict();

export const updateProductSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  sku: skuSchema.optional(),
  description: descriptionSchema,
  categoryId: z.string().uuid().optional(),
  taxRateId: z.string().uuid().nullable().optional(),
  price: priceSchema.optional(),
  costPrice: decimalSchema.optional(),
  reorderLevel: z.number().int().min(0).max(2_147_483_647).optional(),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const productListQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  categoryId: z.string().uuid().optional(),
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
}).strict();
