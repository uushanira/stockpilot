import { z } from 'zod';

const codeSchema = z.string().trim().min(1).max(64)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, 'Code may contain letters, numbers, dots, underscores, and hyphens')
  .transform((value) => value.toUpperCase());
const text = (max: number) => z.string().trim().max(max).nullable().optional();
const email = z.string().trim().email().max(254).transform((value) => value.toLowerCase()).nullable().optional();
const paymentTermsDaysSchema = z.number().int().min(0).max(2_147_483_647);
const paymentTermsDays = paymentTermsDaysSchema.default(0);
const creditLimit = z.string().trim()
  .regex(/^\d{1,13}(?:\.\d{1,2})?$/, 'Use a non-negative amount with up to 13 whole and 2 fractional digits')
  .transform((value) => {
    const [whole, fraction = ''] = value.split('.');
    return `${whole}.${fraction.padEnd(2, '0')}`;
  });

const supplierCreateShape = {
  code: codeSchema,
  name: z.string().trim().min(1).max(160),
  companyName: text(160),
  contactPerson: text(160),
  email,
  phone: text(40),
  address: text(255),
  city: text(120),
  state: text(120),
  country: text(120),
  postalCode: text(32),
  taxRegistrationNumber: text(100),
  paymentTermsDays,
  notes: text(10_000),
};

// PATCH schemas use the same constraints but deliberately omit creation defaults.
const supplierUpdateShape = {
  ...supplierCreateShape,
  paymentTermsDays: paymentTermsDaysSchema,
};

const customerCreateShape = {
  ...supplierCreateShape,
  creditLimit: creditLimit.default('0.00'),
};

const customerUpdateShape = {
  ...supplierUpdateShape,
  creditLimit,
};

const listShape = {
  search: z.string().trim().max(160).optional(),
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  country: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export const createSupplierSchema = z.object(supplierCreateShape).strict();
export const managerUpdateSupplierSchema = z.object(supplierUpdateShape).partial().strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export const adminUpdateSupplierSchema = z.object({ ...supplierUpdateShape, isActive: z.boolean().optional() }).partial().strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export const supplierListQuerySchema = z.object(listShape).strict();

export const createCustomerSchema = z.object(customerCreateShape).strict();
export const managerUpdateCustomerSchema = z.object(customerUpdateShape).partial().strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export const adminUpdateCustomerSchema = z.object({ ...customerUpdateShape, isActive: z.boolean().optional() }).partial().strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export const customerListQuerySchema = z.object(listShape).strict();

export type BusinessPartnerListQuery = z.infer<typeof supplierListQuerySchema>;
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type SupplierManagerUpdate = z.infer<typeof managerUpdateSupplierSchema>;
export type SupplierAdminUpdate = z.infer<typeof adminUpdateSupplierSchema>;
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type CustomerManagerUpdate = z.infer<typeof managerUpdateCustomerSchema>;
export type CustomerAdminUpdate = z.infer<typeof adminUpdateCustomerSchema>;
