import { col, ForeignKeyConstraintError, fn, Op, UniqueConstraintError, where as sqlWhere, WhereOptions } from 'sequelize';
import { Category, Product, TaxRate } from '../models';
import { sequelize } from '../config/database';
import { recordAuditLog, recordOutboxEvent } from './outbox';

export class CatalogError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
    this.name = 'CatalogError';
  }
}

const publicCategory = (category: Category) => ({
  id: category.id,
  name: category.name,
  description: category.description,
  createdAt: category.createdAt,
  updatedAt: category.updatedAt,
});

const publicProduct = (product: Product) => ({
  id: product.id,
  name: product.name,
  sku: product.sku,
  description: product.description,
  categoryId: product.categoryId,
  price: String(product.price),
  costPrice: String(product.costPrice),
  reorderLevel: product.reorderLevel,
  isActive: product.isActive,
  category: product.category ? { id: product.category.id, name: product.category.name } : undefined,
  taxRate: product.taxRate ? { id: product.taxRate.id, name: product.taxRate.name, rate: String(product.taxRate.rate) } : null,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
});

export const listCategories = async () => {
  const categories = await Category.findAll({ order: [['name', 'ASC']] });
  return categories.map(publicCategory);
};

export const getCategory = async (id: string) => {
  const category = await Category.findByPk(id);
  if (!category) throw new CatalogError(404, 'Category not found');
  return publicCategory(category);
};

export const createCategory = async (input: { name: string; description?: string | null }) => {
  const category = await sequelize.transaction(async (transaction) => {
    const created = await Category.create(input, { transaction });
    await recordAuditLog({ action: 'CREATE', entityType: 'category', entityId: created.id, newValues: input }, transaction);
    await recordOutboxEvent('CATEGORY_CHANGED', 'category', created.id, { categoryId: created.id }, transaction);
    return created;
  });
  return publicCategory(category);
};

export const updateCategory = async (id: string, input: { name?: string; description?: string | null }) => {
  const category = await sequelize.transaction(async (transaction) => {
    const existing = await Category.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!existing) throw new CatalogError(404, 'Category not found');
    const previousValues = Object.fromEntries(Object.keys(input).map((key) => [key, existing.get(key)]));
    await existing.update(input, { transaction });
    await recordAuditLog({ action: 'UPDATE', entityType: 'category', entityId: id, previousValues, newValues: input }, transaction);
    await recordOutboxEvent('CATEGORY_CHANGED', 'category', id, { categoryId: id }, transaction);
    return existing;
  });
  return publicCategory(category);
};

export const deleteCategory = async (id: string): Promise<void> => {
  try {
    await sequelize.transaction(async (transaction) => {
      const category = await Category.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!category) throw new CatalogError(404, 'Category not found');
      const previousValues = { name: category.name, description: category.description };
      await category.destroy({ transaction });
      await recordAuditLog({ action: 'DELETE', entityType: 'category', entityId: id, previousValues }, transaction);
      await recordOutboxEvent('CATEGORY_CHANGED', 'category', id, { categoryId: id, deleted: true }, transaction);
    });
  } catch (error) {
    if (error instanceof ForeignKeyConstraintError) {
      throw new CatalogError(409, 'Category cannot be deleted while products use it');
    }
    throw error;
  }
};

export interface ProductListQuery {
  search?: string;
  page: number;
  pageSize: number;
  categoryId?: string;
  isActive?: boolean;
}

export const listProducts = async (query: ProductListQuery) => {
  const filters: WhereOptions[] = [];
  if (query.categoryId) filters.push({ categoryId: query.categoryId });
  if (query.isActive !== undefined) filters.push({ isActive: query.isActive });
  if (query.search) {
    const escapedSearch = query.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
    filters.push({ [Op.or]: [
      sqlWhere(fn('LOWER', col('name')), { [Op.like]: `%${escapedSearch}%` }),
      sqlWhere(fn('LOWER', col('sku')), { [Op.like]: `%${escapedSearch}%` }),
      sqlWhere(fn('LOWER', col('description')), { [Op.like]: `%${escapedSearch}%` }),
    ] });
  }
  const where: WhereOptions = filters.length > 0 ? { [Op.and]: filters } : {};

  const offset = (query.page - 1) * query.pageSize;
  const result = await Product.findAndCountAll({
    where,
    include: [
      { model: Category, as: 'category', attributes: ['id', 'name'] },
      { model: TaxRate, as: 'taxRate', attributes: ['id', 'name', 'rate'] },
    ],
    order: [['createdAt', 'DESC'], ['id', 'ASC']],
    limit: query.pageSize,
    offset,
  });
  return {
    products: result.rows.map(publicProduct),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total: result.count,
      totalPages: Math.ceil(result.count / query.pageSize),
    },
  };
};

export const getProduct = async (id: string) => {
  const product = await Product.findByPk(id, {
    include: [
      { model: Category, as: 'category', attributes: ['id', 'name'] },
      { model: TaxRate, as: 'taxRate', attributes: ['id', 'name', 'rate'] },
    ],
  });
  if (!product) throw new CatalogError(404, 'Product not found');
  return publicProduct(product);
};

export interface ProductInput {
  name?: string;
  sku?: string;
  description?: string | null;
  categoryId?: string;
  taxRateId?: string | null;
  price?: string;
  costPrice?: string;
  reorderLevel?: number;
  isActive?: boolean;
}

export interface CreateProductInput extends ProductInput {
  name: string;
  sku: string;
  categoryId: string;
  price: string;
  costPrice: string;
}

const validateCategory = async (categoryId: string): Promise<void> => {
  if (!(await Category.findByPk(categoryId))) throw new CatalogError(400, 'Category does not exist');
};

const validateTaxRate = async (taxRateId?: string | null): Promise<void> => {
  if (!taxRateId) return;
  const rate = await TaxRate.findByPk(taxRateId);
  if (!rate) throw new CatalogError(400, 'Tax rate does not exist');
  if (!rate.isActive) throw new CatalogError(409, 'Tax rate is inactive');
};

export const createProduct = async (input: CreateProductInput) => {
  await validateCategory(input.categoryId);
  await validateTaxRate(input.taxRateId);
  try {
    const product = await sequelize.transaction(async (transaction) => {
      const created = await Product.create(input, { transaction });
      await recordAuditLog({ action: 'CREATE', entityType: 'product', entityId: created.id, newValues: { ...input } }, transaction);
      await recordOutboxEvent('PRODUCT_CHANGED', 'product', created.id, { productId: created.id }, transaction);
      return created;
    });
    return getProduct(product.id);
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new CatalogError(409, 'A product with this SKU already exists');
    if (error instanceof ForeignKeyConstraintError) throw new CatalogError(400, 'Category does not exist');
    throw error;
  }
};

export const updateProduct = async (id: string, input: ProductInput) => {
  if (input.categoryId) await validateCategory(input.categoryId);
  if (input.taxRateId !== undefined) await validateTaxRate(input.taxRateId);
  try {
    await sequelize.transaction(async (transaction) => {
      const product = await Product.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!product) throw new CatalogError(404, 'Product not found');
      const previousValues = Object.fromEntries(Object.keys(input).map((key) => [key, product.get(key)]));
      await product.update(input, { transaction });
      await recordAuditLog({ action: input.isActive === false ? 'DEACTIVATE' : 'UPDATE', entityType: 'product', entityId: id, previousValues, newValues: { ...input } }, transaction);
      await recordOutboxEvent('PRODUCT_CHANGED', 'product', id, { productId: id }, transaction);
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new CatalogError(409, 'A product with this SKU already exists');
    if (error instanceof ForeignKeyConstraintError) throw new CatalogError(400, 'Category does not exist');
    throw error;
  }
  return getProduct(id);
};

export const deleteProduct = async (id: string): Promise<void> => {
  await sequelize.transaction(async (transaction) => {
    const product = await Product.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!product) throw new CatalogError(404, 'Product not found');
    const previousValues = { name: product.name, sku: product.sku, categoryId: product.categoryId, isActive: product.isActive };
    await product.destroy({ transaction });
    await recordAuditLog({ action: 'DELETE', entityType: 'product', entityId: id, previousValues }, transaction);
    await recordOutboxEvent('PRODUCT_CHANGED', 'product', id, { productId: id, deleted: true }, transaction);
  });
};
