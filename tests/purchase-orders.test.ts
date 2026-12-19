import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { env } from '../src/config/env';
import { User } from '../src/models/user';
import { UserRole } from '../src/models/user-role';
import * as service from '../src/services/purchase-orders';

const userId = 'a1000000-0000-4000-8000-000000000001';
const orderId = 'a1000000-0000-4000-8000-000000000002';
const productId = 'a1000000-0000-4000-8000-000000000003';
const itemId = 'a1000000-0000-4000-8000-000000000004';

const tokenFor = (role: UserRole) => {
  jest.spyOn(User, 'findByPk').mockResolvedValue(User.build({
    id: userId, name: 'Buyer', email: 'buyer@example.test', passwordHash: 'unused', role,
  }));
  return jwt.sign({ role }, env.JWT_SECRET, { subject: userId, expiresIn: '1h' });
};
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const draft = { id: orderId, status: 'DRAFT', items: [] };
const validOrder = {
  supplierId: 'a1000000-0000-4000-8000-000000000010',
  warehouseId: 'a1000000-0000-4000-8000-000000000011',
  items: [{ productId, orderedQuantity: 3, unitPrice: '0.10' }],
};

describe('Purchase orders and goods receipts API', () => {
  afterEach(() => jest.restoreAllMocks());

  it('requires authentication and gives Staff read-only access', async () => {
    expect((await request(app).get('/api/v1/purchase-orders')).status).toBe(401);
    const list = jest.spyOn(service, 'listPurchaseOrders').mockResolvedValue({ purchaseOrders: [draft], pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } } as never);
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).get('/api/v1/purchase-orders').set(auth(staff))).status).toBe(200);
    const staff2 = tokenFor(UserRole.Staff);
    const denied = await request(app).post('/api/v1/purchase-orders').set(auth(staff2)).send(validOrder);
    expect(denied.status).toBe(403);
    expect(list).toHaveBeenCalled();
  });

  it('allows Admin and Manager to create and update purchase orders', async () => {
    const create = jest.spyOn(service, 'createPurchaseOrder').mockResolvedValue({ ...draft, subtotal: '0.30', totalAmount: '0.30' } as never);
    const manager = tokenFor(UserRole.Manager);
    const response = await request(app).post('/api/v1/purchase-orders').set(auth(manager)).send(validOrder);
    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining(validOrder), userId);

    jest.restoreAllMocks();
    const update = jest.spyOn(service, 'updatePurchaseOrder').mockResolvedValue(draft as never);
    const admin = tokenFor(UserRole.Admin);
    expect((await request(app).patch(`/api/v1/purchase-orders/${orderId}`).set(auth(admin)).send({ notes: 'Revised' })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(orderId, { notes: 'Revised' });
  });

  it('validates order bodies, UUIDs, and idempotency keys', async () => {
    const manager = tokenFor(UserRole.Manager);
    const empty = await request(app).post('/api/v1/purchase-orders').set(auth(manager)).send({ ...validOrder, items: [] });
    expect(empty.status).toBe(400);
    const invalidPrice = await request(app).post('/api/v1/purchase-orders').set(auth(manager)).send({ ...validOrder, items: [{ ...validOrder.items[0], unitPrice: '-1' }] });
    expect(invalidPrice.status).toBe(400);
    const malformed = await request(app).get('/api/v1/purchase-orders/nope').set(auth(manager));
    expect(malformed.status).toBe(400);
    const missingKey = await request(app).post(`/api/v1/purchase-orders/${orderId}/receive`).set(auth(manager)).send({ items: [{ purchaseOrderItemId: itemId, receivedQuantity: 1 }] });
    expect(missingKey.status).toBe(400);
  });

  it('approves, cancels and receives only for Admin or Manager', async () => {
    const approve = jest.spyOn(service, 'approvePurchaseOrder').mockResolvedValue(draft as never);
    const manager = tokenFor(UserRole.Manager);
    expect((await request(app).post(`/api/v1/purchase-orders/${orderId}/approve`).set(auth(manager))).status).toBe(200);
    expect(approve).toHaveBeenCalledWith(orderId, userId);

    jest.restoreAllMocks();
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).post(`/api/v1/purchase-orders/${orderId}/cancel`).set(auth(staff))).status).toBe(403);
    const grn = await request(app).post(`/api/v1/purchase-orders/${orderId}/receive`).set(auth(staff)).set('Idempotency-Key', 'test-key-123').send({ items: [{ purchaseOrderItemId: itemId, receivedQuantity: 1 }] });
    expect(grn.status).toBe(403);
  });

  it('passes search, filters and pagination through validated list queries', async () => {
    const list = jest.spyOn(service, 'listPurchaseOrders').mockResolvedValue({ purchaseOrders: [], pagination: { page: 2, pageSize: 5, total: 0, totalPages: 0 } } as never);
    const staff = tokenFor(UserRole.Staff);
    const response = await request(app).get('/api/v1/purchase-orders')
      .query({ search: 'po-2026', status: 'APPROVED', page: '2', pageSize: '5' }).set(auth(staff));
    expect(response.status).toBe(200);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ search: 'po-2026', status: 'APPROVED', page: 2, pageSize: 5 }));
  });

  it('serves immutable receipt history to Staff and requires receipt authentication', async () => {
    expect((await request(app).get('/api/v1/goods-receipts')).status).toBe(401);
    const list = jest.spyOn(service, 'listGoodsReceipts').mockResolvedValue({ goodsReceipts: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } } as never);
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).get('/api/v1/goods-receipts').query({ page: '1' }).set(auth(staff))).status).toBe(200);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }));
  });
});
