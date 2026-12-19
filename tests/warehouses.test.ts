import jwt from 'jsonwebtoken';
import request from 'supertest';
import { Op, UniqueConstraintError } from 'sequelize';
import app from '../src/app';
import { env } from '../src/config/env';
import { User, UserRole } from '../src/models/user';
import { Warehouse } from '../src/models/warehouse';
import { AuditLog, OutboxEvent } from '../src/models/phase8';
import { mockPhase8Persistence } from './support/phase8-persistence';

const userId = '80000000-0000-4000-8000-000000000008';
const warehouseId = '90000000-0000-4000-8000-000000000009';

const warehouse = (values: Record<string, unknown> = {}) => Warehouse.build({
  id: warehouseId,
  name: 'Muscat Central',
  code: 'MCT-01',
  address: 'Warehouse Road',
  city: 'Muscat',
  state: 'Muscat Governorate',
  country: 'Oman',
  postalCode: '100',
  description: 'Main distribution warehouse',
  isActive: true,
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  updatedAt: new Date('2025-01-01T00:00:00.000Z'),
  ...values,
} as never);

const tokenFor = (role: UserRole) => {
  jest.spyOn(User, 'findByPk').mockResolvedValue(User.build({
    id: userId,
    name: 'Warehouse Tester',
    email: 'warehouse@example.com',
    passwordHash: 'not-used',
    role,
  }));
  return jwt.sign({ role }, env.JWT_SECRET, { subject: userId, expiresIn: '1h' });
};

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const validInput = { name: 'Muscat Central', code: ' mct-01 ', city: 'Muscat', country: 'Oman' };

describe('Warehouse API', () => {
  beforeEach(() => { mockPhase8Persistence(); });
  afterEach(() => jest.restoreAllMocks());

  it('requires authentication for warehouse reads', async () => {
    const response = await request(app).get('/api/v1/warehouses');
    expect(response.status).toBe(401);
  });

  it('creates a warehouse for a Manager and normalizes its code', async () => {
    const token = tokenFor(UserRole.Manager);
    const create = jest.spyOn(Warehouse, 'create').mockResolvedValue(warehouse());
    const response = await request(app).post('/api/v1/warehouses').set(auth(token)).send(validInput);
    expect(response.status).toBe(201);
    expect(response.body.data.warehouse).toMatchObject({ code: 'MCT-01', isActive: true });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ code: 'MCT-01', isActive: true }), expect.objectContaining({ transaction: expect.any(Object) }));
    const transaction = (create.mock.calls[0][1] as { transaction: object }).transaction;
    expect((jest.mocked(AuditLog.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);
    expect((jest.mocked(OutboxEvent.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);
    expect(response.body.data.warehouse).not.toHaveProperty('passwordHash');
  });

  it('allows Admin creation and rejects Staff creation', async () => {
    const admin = tokenFor(UserRole.Admin);
    jest.spyOn(Warehouse, 'create').mockResolvedValue(warehouse());
    expect((await request(app).post('/api/v1/warehouses').set(auth(admin)).send(validInput)).status).toBe(201);

    jest.restoreAllMocks();
    mockPhase8Persistence();
    const staff = tokenFor(UserRole.Staff);
    const denied = await request(app).post('/api/v1/warehouses').set(auth(staff)).send(validInput);
    expect(denied.status).toBe(403);
  });

  it('validates required fields, unknown properties, malformed code, and empty updates', async () => {
    const manager = tokenFor(UserRole.Manager);
    const invalidCreate = await request(app).post('/api/v1/warehouses').set(auth(manager)).send({ ...validInput, code: 'bad code' });
    expect(invalidCreate.status).toBe(400);
    const unknown = await request(app).post('/api/v1/warehouses').set(auth(manager)).send({ ...validInput, inventory: 1 });
    expect(unknown.status).toBe(400);
    const emptyPatch = await request(app).patch(`/api/v1/warehouses/${warehouseId}`).set(auth(manager)).send({});
    expect(emptyPatch.status).toBe(400);
  });

  it('reports duplicate codes as HTTP 409 on create and update', async () => {
    const manager = tokenFor(UserRole.Manager);
    jest.spyOn(Warehouse, 'create').mockRejectedValue(new UniqueConstraintError({ errors: [], fields: { code: 'MCT-01' } }));
    const duplicateCreate = await request(app).post('/api/v1/warehouses').set(auth(manager)).send(validInput);
    expect(duplicateCreate.status).toBe(409);

    jest.restoreAllMocks();
    mockPhase8Persistence();
    const manager2 = tokenFor(UserRole.Manager);
    const target = warehouse();
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(target);
    jest.spyOn(target, 'update').mockRejectedValue(new UniqueConstraintError({ errors: [], fields: { code: 'MCT-01' } }));
    const duplicateUpdate = await request(app).patch(`/api/v1/warehouses/${warehouseId}`).set(auth(manager2)).send({ code: 'MCT-01' });
    expect(duplicateUpdate.status).toBe(409);
  });

  it('lists warehouses to Staff with pagination, search, and active filtering', async () => {
    const staff = tokenFor(UserRole.Staff);
    const findAndCountAll = jest.spyOn(Warehouse, 'findAndCountAll').mockResolvedValue({ count: 1, rows: [warehouse()] } as never);
    const response = await request(app).get('/api/v1/warehouses')
      .query({ search: 'mct', isActive: 'true', page: '2', pageSize: '10' }).set(auth(staff));
    expect(response.status).toBe(200);
    expect(response.body.data.warehouses[0]).toMatchObject({ name: 'Muscat Central', code: 'MCT-01' });
    expect(response.body.data.pagination).toEqual({ page: 2, pageSize: 10, total: 1, totalPages: 1 });
    expect(findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({ limit: 10, offset: 10 }));
    const options = findAndCountAll.mock.calls[0][0] as { where: { [Op.and]: Array<Record<PropertyKey, unknown>> } };
    const filters = options.where[Op.and];
    expect(filters).toContainEqual({ isActive: true });

    const searchFilter = filters.find((filter) => Object.prototype.hasOwnProperty.call(filter, Op.or)) as {
      [Op.or]: Array<{
        attribute: { args: Array<{ col: string }> };
        logic: { [Op.like]: string };
      }>;
    };
    expect(searchFilter).toBeDefined();
    const searchConditions = searchFilter[Op.or];
    expect(searchConditions.map((condition) => condition.attribute.args[0].col)).toEqual(['name', 'code']);
    expect(searchConditions.map((condition) => condition.logic[Op.like])).toEqual(['%mct%', '%mct%']);

    findAndCountAll.mockClear();
    const inactiveResponse = await request(app).get('/api/v1/warehouses')
      .query({ search: 'mct', isActive: 'false', page: '1', pageSize: '20' }).set(auth(staff));
    expect(inactiveResponse.status).toBe(200);
    const inactiveOptions = findAndCountAll.mock.calls[0][0] as { where: { [Op.and]: Array<Record<PropertyKey, unknown>> } };
    expect(inactiveOptions.where[Op.and]).toContainEqual({ isActive: false });
  });

  it('rejects invalid list query parameters', async () => {
    const staff = tokenFor(UserRole.Staff);
    const response = await request(app).get('/api/v1/warehouses').query({ page: '0', pageSize: '101', isActive: 'yes' }).set(auth(staff));
    expect(response.status).toBe(400);
  });

  it('returns one warehouse and reports missing or malformed IDs', async () => {
    const staff = tokenFor(UserRole.Staff);
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(warehouse());
    const found = await request(app).get(`/api/v1/warehouses/${warehouseId}`).set(auth(staff));
    expect(found.status).toBe(200);
    expect(found.body.data.warehouse).toMatchObject({ id: warehouseId, postalCode: '100' });

    jest.restoreAllMocks();
    mockPhase8Persistence();
    const staff2 = tokenFor(UserRole.Staff);
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(null);
    expect((await request(app).get(`/api/v1/warehouses/${warehouseId}`).set(auth(staff2))).status).toBe(404);
    expect((await request(app).get('/api/v1/warehouses/not-a-uuid').set(auth(staff2))).status).toBe(400);
  });

  it('allows Manager and Admin updates, while Staff cannot update', async () => {
    const existing = warehouse();
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(existing);
    jest.spyOn(existing, 'update').mockImplementation(async (input) => {
      Object.assign(existing, input);
      return existing;
    });
    jest.spyOn(Warehouse, 'create').mockResolvedValue(warehouse());
    const manager = tokenFor(UserRole.Manager);
    const updated = await request(app).patch(`/api/v1/warehouses/${warehouseId}`).set(auth(manager)).send({ name: 'Updated Warehouse' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.warehouse.name).toBe('Updated Warehouse');

    jest.restoreAllMocks();
    mockPhase8Persistence();
    const admin = tokenFor(UserRole.Admin);
    const adminTarget = warehouse();
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(adminTarget);
    jest.spyOn(adminTarget, 'update').mockResolvedValue(adminTarget);
    expect((await request(app).patch(`/api/v1/warehouses/${warehouseId}`).set(auth(admin)).send({ isActive: false })).status).toBe(200);

    jest.restoreAllMocks();
    mockPhase8Persistence();
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).patch(`/api/v1/warehouses/${warehouseId}`).set(auth(staff)).send({ name: 'Nope' })).status).toBe(403);
  });

  it('allows only Admin to delete and returns 404 for a missing warehouse', async () => {
    const manager = tokenFor(UserRole.Manager);
    expect((await request(app).delete(`/api/v1/warehouses/${warehouseId}`).set(auth(manager))).status).toBe(403);

    jest.restoreAllMocks();
    mockPhase8Persistence();
    const admin = tokenFor(UserRole.Admin);
    const target = warehouse();
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(target);
    jest.spyOn(target, 'destroy').mockResolvedValue();
    expect((await request(app).delete(`/api/v1/warehouses/${warehouseId}`).set(auth(admin))).status).toBe(204);

    jest.restoreAllMocks();
    mockPhase8Persistence();
    const admin2 = tokenFor(UserRole.Admin);
    jest.spyOn(Warehouse, 'findByPk').mockResolvedValue(null);
    expect((await request(app).delete(`/api/v1/warehouses/${warehouseId}`).set(auth(admin2))).status).toBe(404);
  });
});
