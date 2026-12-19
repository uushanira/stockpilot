import jwt from 'jsonwebtoken';
import request from 'supertest';
import { ForeignKeyConstraintError, UniqueConstraintError } from 'sequelize';
import app from '../src/app';
import { Category, Product } from '../src/models';
import { User, UserRole } from '../src/models/user';
import { env } from '../src/config/env';
import { AuditLog, OutboxEvent } from '../src/models/phase8';
import { mockPhase8Persistence } from './support/phase8-persistence';

const userId = '10000000-0000-4000-8000-000000000001';
const categoryId = '20000000-0000-4000-8000-000000000002';
const productId = '30000000-0000-4000-8000-000000000003';

const category = (id = categoryId) => Category.build({
  id,
  name: 'Hardware',
  description: 'Hardware supplies',
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  updatedAt: new Date('2025-01-01T00:00:00.000Z'),
});

const product = () => Product.build({
  id: productId,
  name: 'Steel bolt',
  sku: 'BOLT-001',
  description: 'M8 bolt',
  categoryId,
  price: '19.90',
  costPrice: '8.25',
  reorderLevel: 5,
  isActive: true,
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  updatedAt: new Date('2025-01-01T00:00:00.000Z'),
});

const tokenFor = (role: UserRole): string => {
  const user = User.build({
    id: userId,
    name: 'Catalog Tester',
    email: 'catalog@example.com',
    passwordHash: 'not-used-in-this-suite',
    role,
  });
  jest.spyOn(User, 'findByPk').mockResolvedValue(user);
  return jwt.sign({ role }, env.JWT_SECRET, { subject: userId, expiresIn: '1h' });
};

const authorized = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Category and product APIs', () => {
  beforeEach(() => { mockPhase8Persistence(); });
  afterEach(() => jest.restoreAllMocks());

  describe('categories', () => {
    it('allows authenticated users to read categories', async () => {
      const token = tokenFor(UserRole.Staff);
      jest.spyOn(Category, 'findAll').mockResolvedValue([category()]);

      const response = await request(app).get('/api/v1/categories').set(authorized(token));

      expect(response.status).toBe(200);
      expect(response.body.data.categories[0]).toMatchObject({ id: categoryId, name: 'Hardware' });
    });

    it('allows Manager category creation and rejects Staff writes', async () => {
      const managerToken = tokenFor(UserRole.Manager);
      const create = jest.spyOn(Category, 'create').mockResolvedValue(category());
      const created = await request(app).post('/api/v1/categories').set(authorized(managerToken))
        .send({ name: 'Hardware', description: 'Hardware supplies' });
      expect(created.status).toBe(201);
      const transaction = (create.mock.calls[0][1] as { transaction: object }).transaction;
      expect((jest.mocked(AuditLog.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);
      expect((jest.mocked(OutboxEvent.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const staffToken = tokenFor(UserRole.Staff);
      const denied = await request(app).post('/api/v1/categories').set(authorized(staffToken))
        .send({ name: 'Office' });
      expect(denied.status).toBe(403);
    });

    it('allows Managers to update and only Admins to delete categories', async () => {
      const existing = category();
      jest.spyOn(Category, 'findByPk').mockResolvedValue(existing);
      jest.spyOn(existing, 'update').mockResolvedValue(existing);
      const managerToken = tokenFor(UserRole.Manager);
      const updated = await request(app).patch(`/api/v1/categories/${categoryId}`)
        .set(authorized(managerToken)).send({ name: 'Tools' });
      expect(updated.status).toBe(200);
      expect(updated.body.data.category.id).toBe(categoryId);

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const managerDeleteToken = tokenFor(UserRole.Manager);
      const denied = await request(app).delete(`/api/v1/categories/${categoryId}`)
        .set(authorized(managerDeleteToken));
      expect(denied.status).toBe(403);

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const adminToken = tokenFor(UserRole.Admin);
      const deleteTarget = category();
      jest.spyOn(Category, 'findByPk').mockResolvedValue(deleteTarget);
      jest.spyOn(deleteTarget, 'destroy').mockResolvedValue();
      const deleted = await request(app).delete(`/api/v1/categories/${categoryId}`).set(authorized(adminToken));
      expect(deleted.status).toBe(204);
    });

    it('rejects deletion when products still reference the category', async () => {
      const adminToken = tokenFor(UserRole.Admin);
      const existing = category();
      jest.spyOn(Category, 'findByPk').mockResolvedValue(existing);
      jest.spyOn(existing, 'destroy').mockRejectedValue(new ForeignKeyConstraintError({
        message: 'foreign key constraint', fields: { category_id: categoryId }, table: 'products',
      }));
      const response = await request(app).delete(`/api/v1/categories/${categoryId}`).set(authorized(adminToken));
      expect(response.status).toBe(409);
    });
  });

  describe('products', () => {
    it('creates products with normalized SKU and decimal string values', async () => {
      const managerToken = tokenFor(UserRole.Manager);
      jest.spyOn(Category, 'findByPk').mockResolvedValue(category());
      const create = jest.spyOn(Product, 'create').mockResolvedValue(product());
      jest.spyOn(Product, 'findByPk').mockResolvedValue(product());

      const response = await request(app).post('/api/v1/products').set(authorized(managerToken)).send({
        name: 'Steel bolt',
        sku: ' bolt-001 ',
        categoryId,
        price: '19.9',
        costPrice: '8.25',
        reorderLevel: 5,
      });

      expect(response.status).toBe(201);
      expect(create).toHaveBeenCalledWith(expect.objectContaining({
        sku: 'BOLT-001', price: '19.90', costPrice: '8.25', isActive: true,
      }), expect.objectContaining({ transaction: expect.any(Object) }));
      const transaction = (create.mock.calls[0][1] as { transaction: object }).transaction;
      expect((jest.mocked(AuditLog.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);
      expect((jest.mocked(OutboxEvent.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);
      expect(response.body.data.product.price).toBe('19.90');
      expect(typeof response.body.data.product.price).toBe('string');

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const staffToken = tokenFor(UserRole.Staff);
      const denied = await request(app).post('/api/v1/products').set(authorized(staffToken)).send({
        name: 'Steel bolt', sku: 'BOLT-001', categoryId, price: '19.90', costPrice: '8.25',
      });
      expect(denied.status).toBe(403);
    });

    it('validates decimal amounts and reports duplicate SKUs as conflicts', async () => {
      const managerToken = tokenFor(UserRole.Manager);
      const invalid = await request(app).post('/api/v1/products').set(authorized(managerToken)).send({
        name: 'Steel bolt', sku: 'BOLT-001', categoryId, price: 19.9, costPrice: '8.25',
      });
      expect(invalid.status).toBe(400);

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const managerToken2 = tokenFor(UserRole.Manager);
      jest.spyOn(Category, 'findByPk').mockResolvedValue(category());
      jest.spyOn(Product, 'create').mockRejectedValue(new UniqueConstraintError({ errors: [], fields: {} }));
      const duplicate = await request(app).post('/api/v1/products').set(authorized(managerToken2)).send({
        name: 'Steel bolt', sku: 'BOLT-001', categoryId, price: '19.90', costPrice: '8.25',
      });
      expect(duplicate.status).toBe(409);
    });

    it('supports filtered pagination and keeps Staff read-only', async () => {
      const staffToken = tokenFor(UserRole.Staff);
      const findAndCountAll = jest.spyOn(Product, 'findAndCountAll');
      findAndCountAll.mockResolvedValue({ count: 1, rows: [product()] } as never);
      const response = await request(app).get('/api/v1/products')
        .query({ search: 'bolt', categoryId, isActive: 'true', page: '2', pageSize: '10' })
        .set(authorized(staffToken));

      expect(response.status).toBe(200);
      expect(response.body.data.pagination).toEqual({ page: 2, pageSize: 10, total: 1, totalPages: 1 });
      expect(findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({ limit: 10, offset: 10 }));

      const denied = await request(app).delete(`/api/v1/products/${productId}`).set(authorized(staffToken));
      expect(denied.status).toBe(403);
    });

    it('allows Managers to update products and Admins to delete them', async () => {
      const existing = product();
      const managerToken = tokenFor(UserRole.Manager);
      jest.spyOn(Product, 'findByPk').mockResolvedValue(existing);
      jest.spyOn(existing, 'update').mockResolvedValue(existing);
      jest.spyOn(Category, 'findByPk').mockResolvedValue(category());
      const updateResponse = await request(app).patch(`/api/v1/products/${productId}`)
        .set(authorized(managerToken)).send({ isActive: false });
      expect(updateResponse.status).toBe(200);
      const managerDelete = await request(app).delete(`/api/v1/products/${productId}`)
        .set(authorized(managerToken));
      expect(managerDelete.status).toBe(403);

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const adminToken = tokenFor(UserRole.Admin);
      const deleteTarget = product();
      jest.spyOn(Product, 'findByPk').mockResolvedValue(deleteTarget);
      jest.spyOn(deleteTarget, 'destroy').mockResolvedValue();
      const deleteResponse = await request(app).delete(`/api/v1/products/${productId}`).set(authorized(adminToken));
      expect(deleteResponse.status).toBe(204);
    });
  });
});
