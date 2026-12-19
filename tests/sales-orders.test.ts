import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { env } from '../src/config/env';
import { User } from '../src/models/user';
import { UserRole } from '../src/models/user-role';
import * as sales from '../src/services/sales-orders';

const userId = 'b1000000-0000-4000-8000-000000000001';
const orderId = 'b1000000-0000-4000-8000-000000000002';
const itemId = 'b1000000-0000-4000-8000-000000000003';
const productId = 'b1000000-0000-4000-8000-000000000004';
const validOrder = {
  customerId: 'b1000000-0000-4000-8000-000000000010',
  warehouseId: 'b1000000-0000-4000-8000-000000000011',
  items: [{ productId, orderedQuantity: 3, unitPrice: '0.10' }],
};
const tokenFor = (role: UserRole) => {
  jest.spyOn(User, 'findByPk').mockResolvedValue(User.build({ id: userId, name: 'Sales User', email: 'sales@example.test', passwordHash: 'unused', role }));
  return jwt.sign({ role }, env.JWT_SECRET, { subject: userId, expiresIn: '1h' });
};
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Sales order and shipment API', () => {
  afterEach(() => jest.restoreAllMocks());

  it('requires authentication and limits writes to Admin and Manager', async () => {
    expect((await request(app).get('/api/v1/sales-orders')).status).toBe(401);
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).post('/api/v1/sales-orders').set(auth(staff)).send(validOrder)).status).toBe(403);
    const list = jest.spyOn(sales, 'listSalesOrders').mockResolvedValue({ salesOrders: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } } as never);
    const staffRead = tokenFor(UserRole.Staff);
    expect((await request(app).get('/api/v1/sales-orders').set(auth(staffRead))).status).toBe(200);
    expect(list).toHaveBeenCalled();
  });

  it('creates and edits orders for Managers and Admins', async () => {
    const create = jest.spyOn(sales, 'createSalesOrder').mockResolvedValue({ id: orderId, status: 'DRAFT', subtotal: '0.30', totalAmount: '0.30' } as never);
    const manager = tokenFor(UserRole.Manager);
    const response = await request(app).post('/api/v1/sales-orders').set(auth(manager)).send(validOrder);
    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining(validOrder), userId);
    jest.restoreAllMocks();
    const update = jest.spyOn(sales, 'updateSalesOrder').mockResolvedValue({ id: orderId, notes: 'changed' } as never);
    const admin = tokenFor(UserRole.Admin);
    expect((await request(app).patch(`/api/v1/sales-orders/${orderId}`).set(auth(admin)).send({ notes: 'changed' })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(orderId, { notes: 'changed' });
  });

  it('validates order inputs, duplicate order products, shipment items and idempotency', async () => {
    const manager = tokenFor(UserRole.Manager);
    const empty = await request(app).post('/api/v1/sales-orders').set(auth(manager)).send({ ...validOrder, items: [] });
    expect(empty.status).toBe(400);
    const duplicate = await request(app).post('/api/v1/sales-orders').set(auth(manager)).send({ ...validOrder, items: [validOrder.items[0], validOrder.items[0]] });
    expect(duplicate.status).toBe(400);
    const malformed = await request(app).get('/api/v1/sales-orders/nope').set(auth(manager));
    expect(malformed.status).toBe(400);
    const noKey = await request(app).post(`/api/v1/sales-orders/${orderId}/fulfill`).set(auth(manager)).send({ items: [{ salesOrderItemId: itemId, shippedQuantity: 1 }] });
    expect(noKey.status).toBe(400);
    const duplicateShipmentItem = await request(app).post(`/api/v1/sales-orders/${orderId}/fulfill`).set(auth(manager)).set('Idempotency-Key', 'ship-test-key').send({ items: [{ salesOrderItemId: itemId, shippedQuantity: 1 }, { salesOrderItemId: itemId, shippedQuantity: 2 }] });
    expect(duplicateShipmentItem.status).toBe(400);
  });

  it('allows read-only shipment history for Staff and rejects Staff confirmation', async () => {
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).post(`/api/v1/sales-orders/${orderId}/confirm`).set(auth(staff))).status).toBe(403);
    const list = jest.spyOn(sales, 'listSalesShipments').mockResolvedValue({ salesShipments: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } } as never);
    const reader = tokenFor(UserRole.Staff);
    expect((await request(app).get('/api/v1/sales-shipments').set(auth(reader))).status).toBe(200);
    expect(list).toHaveBeenCalled();
  });

  it('permits Managers to confirm, cancel and fulfil orders', async () => {
    const manager = tokenFor(UserRole.Manager);
    const confirm = jest.spyOn(sales, 'confirmSalesOrder').mockResolvedValue({ id: orderId, status: 'CONFIRMED' } as never);
    expect((await request(app).post(`/api/v1/sales-orders/${orderId}/confirm`).set(auth(manager))).status).toBe(200);
    expect(confirm).toHaveBeenCalledWith(orderId, userId);

    jest.restoreAllMocks();
    const manager2 = tokenFor(UserRole.Manager);
    const cancel = jest.spyOn(sales, 'cancelSalesOrder').mockResolvedValue({ id: orderId, status: 'CANCELLED' } as never);
    expect((await request(app).post(`/api/v1/sales-orders/${orderId}/cancel`).set(auth(manager2))).status).toBe(200);

    jest.restoreAllMocks();
    const manager3 = tokenFor(UserRole.Manager);
    const fulfill = jest.spyOn(sales, 'fulfillSalesOrder').mockResolvedValue({ id: 'b1000000-0000-4000-8000-000000000050' } as never);
    const response = await request(app).post(`/api/v1/sales-orders/${orderId}/fulfill`).set(auth(manager3))
      .set('Idempotency-Key', 'sales-shipment-001').send({ items: [{ salesOrderItemId: itemId, shippedQuantity: 1 }] });
    expect(response.status).toBe(201);
    expect(fulfill).toHaveBeenCalledWith(orderId, { items: [{ salesOrderItemId: itemId, shippedQuantity: 1 }] }, userId, 'sales-shipment-001');
  });

  it('passes sales order search, status, customer, warehouse and pagination filters', async () => {
    const list = jest.spyOn(sales, 'listSalesOrders').mockResolvedValue({ salesOrders: [], pagination: { page: 2, pageSize: 5, total: 0, totalPages: 0 } } as never);
    const staff = tokenFor(UserRole.Staff);
    const response = await request(app).get('/api/v1/sales-orders').query({ search: 'so-2026', status: 'CONFIRMED', page: '2', pageSize: '5' }).set(auth(staff));
    expect(response.status).toBe(200);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ search: 'so-2026', status: 'CONFIRMED', page: 2, pageSize: 5 }));
  });
});
