import jwt from 'jsonwebtoken';
import request from 'supertest';
import { Model, ModelStatic, Op, UniqueConstraintError } from 'sequelize';
import app from '../src/app';
import { env } from '../src/config/env';
import { Customer } from '../src/models/customer';
import { Supplier } from '../src/models/supplier';
import { User, UserRole } from '../src/models/user';
import { AuditLog, OutboxEvent } from '../src/models/phase8';
import { mockPhase8Persistence } from './support/phase8-persistence';

const userId = 'd0000000-0000-4000-8000-000000000001';
const recordId = 'd0000000-0000-4000-8000-000000000002';
const validSupplier = {
  code: ' acme-001 ', name: '  Acme Supplies  ', companyName: '  Acme Ltd  ',
  email: ' BUYING@ACME.EXAMPLE ', country: '  Oman  ', taxRegistrationNumber: ' TAX-42 ', paymentTermsDays: 30,
};
const validCustomer = {
  code: ' cust-001 ', name: '  Customer One  ', companyName: '  Customer Co  ',
  email: ' SALES@CUSTOMER.EXAMPLE ', country: '  Oman  ', taxRegistrationNumber: ' TAX-42 ',
  paymentTermsDays: 15, creditLimit: '1234567890123.45',
};

const makeSupplier = (overrides: Record<string, unknown> = {}) => Supplier.build({
  id: recordId, code: 'ACME-001', name: 'Acme Supplies', companyName: 'Acme Ltd', contactPerson: null,
  email: 'buying@acme.example', phone: null, address: null, city: null, state: null, country: 'Oman',
  postalCode: null, taxRegistrationNumber: 'TAX-42', paymentTermsDays: 30, notes: null, isActive: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'), updatedAt: new Date('2026-01-01T00:00:00.000Z'), ...overrides,
} as never);
const makeCustomer = (overrides: Record<string, unknown> = {}) => Customer.build({
  id: recordId, code: 'CUST-001', name: 'Customer One', companyName: 'Customer Co', contactPerson: null,
  email: 'sales@customer.example', phone: null, address: null, city: null, state: null, country: 'Oman',
  postalCode: null, taxRegistrationNumber: 'TAX-42', paymentTermsDays: 15, creditLimit: '1234567890123.45',
  notes: null, isActive: true, createdAt: new Date('2026-01-01T00:00:00.000Z'), updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
} as never);

const tokenFor = (role: UserRole) => {
  jest.spyOn(User, 'findByPk').mockResolvedValue(User.build({
    id: userId, name: 'Partner Tester', email: 'partner@example.com', passwordHash: 'not-used', role,
  }));
  return jwt.sign({ role }, env.JWT_SECRET, { subject: userId, expiresIn: '1h' });
};
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

interface ResourceConfig {
  label: string;
  path: string;
  resource: 'supplier' | 'customer';
  model: ModelStatic<Model>;
  makeRecord: () => Model;
  createBody: Record<string, unknown>;
  expectedNormalized: Record<string, unknown>;
}

const runPartnerApiTests = (config: ResourceConfig): void => {
  describe(`${config.label} API`, () => {
    beforeEach(() => { mockPhase8Persistence(); });
    afterEach(() => jest.restoreAllMocks());

    it('requires authentication and permits authenticated read access', async () => {
      expect((await request(app).get(`/api/v1/${config.path}`)).status).toBe(401);
      const staff = tokenFor(UserRole.Staff);
      jest.spyOn(config.model, 'findAndCountAll').mockResolvedValue({ count: 1, rows: [config.makeRecord()] } as never);
      const response = await request(app).get(`/api/v1/${config.path}`).set(auth(staff));
      expect(response.status).toBe(200);
      expect(response.body.data[`${config.path}`]).toHaveLength(1);
    });

    it('creates for Managers and normalizes codes, emails, and strings', async () => {
      const manager = tokenFor(UserRole.Manager);
      const create = jest.spyOn(config.model, 'create').mockResolvedValue(config.makeRecord() as never);
      const response = await request(app).post(`/api/v1/${config.path}`).set(auth(manager)).send(config.createBody);
      expect(response.status).toBe(201);
      expect(response.body.data[config.resource]).toMatchObject(config.expectedNormalized);
      expect(create).toHaveBeenCalledWith(expect.objectContaining({
        code: config.expectedNormalized.code,
        name: config.expectedNormalized.name,
        email: config.expectedNormalized.email,
      }), expect.objectContaining({ transaction: expect.any(Object) }));
      const transaction = ((create.mock.calls[0][1] as { transaction: object }).transaction);
      expect((jest.mocked(AuditLog.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);
      expect((jest.mocked(OutboxEvent.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(transaction);
    });

    it('rejects duplicate codes with HTTP 409 on create and update', async () => {
      const manager = tokenFor(UserRole.Manager);
      jest.spyOn(config.model, 'create').mockRejectedValue(new UniqueConstraintError({ errors: [], fields: { code: 'ACME-001' } }));
      const created = await request(app).post(`/api/v1/${config.path}`).set(auth(manager)).send(config.createBody);
      expect(created.status).toBe(409);

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const manager2 = tokenFor(UserRole.Manager);
      const record = config.makeRecord();
      jest.spyOn(config.model, 'findByPk').mockResolvedValue(record as never);
      jest.spyOn(record, 'update').mockRejectedValue(new UniqueConstraintError({ errors: [], fields: { code: 'ACME-001' } }));
      const updated = await request(app).patch(`/api/v1/${config.path}/${recordId}`).set(auth(manager2)).send({ code: 'ACME-001' });
      expect(updated.status).toBe(409);
    });

    it('validates required values, email, payment terms, credit limit, and strict fields', async () => {
      const manager = tokenFor(UserRole.Manager);
      const body = config.createBody;
      const invalidEmail = await request(app).post(`/api/v1/${config.path}`).set(auth(manager)).send({ ...body, email: 'not-an-email' });
      expect(invalidEmail.status).toBe(400);
      const invalidTerms = await request(app).post(`/api/v1/${config.path}`).set(auth(manager)).send({ ...body, paymentTermsDays: -1 });
      expect(invalidTerms.status).toBe(400);
      const missingRequired = await request(app).post(`/api/v1/${config.path}`).set(auth(manager)).send({ ...body, name: '  ' });
      expect(missingRequired.status).toBe(400);
      const extra = await request(app).post(`/api/v1/${config.path}`).set(auth(manager)).send({ ...body, unrelated: true });
      expect(extra.status).toBe(400);
      if (config.resource === 'customer') {
        const invalidCredit = await request(app).post(`/api/v1/${config.path}`).set(auth(manager)).send({ ...body, creditLimit: '-0.01' });
        expect(invalidCredit.status).toBe(400);
      }
    });

    it('lets Staff read but denies Staff writes and Manager deactivation', async () => {
      const staff = tokenFor(UserRole.Staff);
      expect((await request(app).post(`/api/v1/${config.path}`).set(auth(staff)).send(config.createBody)).status).toBe(403);
      expect((await request(app).patch(`/api/v1/${config.path}/${recordId}`).set(auth(staff)).send({ name: 'Changed' })).status).toBe(403);
      expect((await request(app).delete(`/api/v1/${config.path}/${recordId}`).set(auth(staff))).status).toBe(403);

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const manager = tokenFor(UserRole.Manager);
      for (const isActive of [false, true]) {
        const statusChange = await request(app).patch(`/api/v1/${config.path}/${recordId}`).set(auth(manager)).send({ isActive });
        expect(statusChange.status).toBe(400);
      }
      expect((await request(app).delete(`/api/v1/${config.path}/${recordId}`).set(auth(manager))).status).toBe(403);
    });

    it('supports search, active/country filters, consistent pagination, and inactive records', async () => {
      const staff = tokenFor(UserRole.Staff);
      const inactiveRecord = config.makeRecord() as Model & { isActive: boolean };
      inactiveRecord.isActive = false;
      // Total count spans both pages; one returned inactive row is the page-two fixture.
      const find = jest.spyOn(config.model, 'findAndCountAll').mockResolvedValue({ count: 11, rows: [inactiveRecord] } as never);
      const response = await request(app).get(`/api/v1/${config.path}`)
        .query({ search: 'partner', isActive: 'false', country: 'oman', page: '2', pageSize: '10' }).set(auth(staff));
      expect(response.status).toBe(200);
      expect(response.body.data[config.path][0].isActive).toBe(false);
      expect(response.body.data.pagination).toEqual({ page: 2, pageSize: 10, total: 11, totalPages: 2 });
      const options = find.mock.calls[0][0] as {
        where: { [Op.and]: Array<Record<PropertyKey, unknown> & { attribute?: { args?: Array<{ col?: string }> }; comparator?: symbol; logic?: unknown }> };
        limit: number;
        offset: number;
      };
      const clauses = options.where[Op.and];
      expect(clauses).toContainEqual({ isActive: false });
      expect(clauses).toContainEqual({ country: 'oman' });
      const search = clauses.find((clause) => Object.prototype.hasOwnProperty.call(clause, Op.or)) as { [Op.or]: Array<{ attribute: { args: Array<{ col: string }> }; logic: { [Op.like]: string } }> };
      expect(search[Op.or].map((condition) => condition.attribute.args[0].col)).toEqual(['name', 'code', 'company_name', 'email']);
      expect(search[Op.or].map((condition) => condition.logic[Op.like])).toEqual(Array(4).fill('%partner%'));
      expect(options.limit).toBe(10);
      expect(options.offset).toBe(10);

      find.mockClear();
      const activeRecord = config.makeRecord() as Model & { isActive: boolean };
      activeRecord.isActive = true;
      find.mockResolvedValue({ count: 1, rows: [activeRecord] } as never);
      const activeList = await request(app).get(`/api/v1/${config.path}`).query({ isActive: 'true' }).set(auth(staff));
      expect(activeList.status).toBe(200);
      expect(activeList.body.data[config.path][0].isActive).toBe(true);
      const activeOptions = find.mock.calls[0][0] as { where: { [Op.and]: Array<Record<string, unknown>> } };
      expect(activeOptions.where[Op.and]).toContainEqual({ isActive: true });
    });

    it('retrieves records, returns 404 for missing IDs, and rejects malformed UUIDs', async () => {
      const staff = tokenFor(UserRole.Staff);
      jest.spyOn(config.model, 'findByPk').mockResolvedValue(config.makeRecord() as never);
      const found = await request(app).get(`/api/v1/${config.path}/${recordId}`).set(auth(staff));
      expect(found.status).toBe(200);
      expect(found.body.data[config.resource].id).toBe(recordId);

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const staff2 = tokenFor(UserRole.Staff);
      jest.spyOn(config.model, 'findByPk').mockResolvedValue(null);
      expect((await request(app).get(`/api/v1/${config.path}/${recordId}`).set(auth(staff2))).status).toBe(404);
      expect((await request(app).get(`/api/v1/${config.path}/bad-id`).set(auth(staff2))).status).toBe(400);
    });

    it('allows Manager business-detail updates, Admin status changes, and logical deletion', async () => {
      const manager = tokenFor(UserRole.Manager);
      const managerRecord = config.makeRecord();
      jest.spyOn(config.model, 'findByPk').mockResolvedValue(managerRecord as never);
      jest.spyOn(managerRecord, 'update').mockImplementation(async (values) => { Object.assign(managerRecord, values); return managerRecord; });
      const edited = await request(app).patch(`/api/v1/${config.path}/${recordId}`).set(auth(manager)).send({ name: 'Updated name' });
      expect(edited.status).toBe(200);
      expect(edited.body.data[config.resource].name).toBe('Updated name');

      jest.restoreAllMocks();
      mockPhase8Persistence();
      const admin = tokenFor(UserRole.Admin);
      const adminRecord = config.makeRecord() as Model & { isActive: boolean };
      const partnerFields = adminRecord as unknown as { paymentTermsDays: number; creditLimit?: string };
      const priorPaymentTermsDays = partnerFields.paymentTermsDays;
      const priorCreditLimit = partnerFields.creditLimit;
      jest.spyOn(config.model, 'findByPk').mockResolvedValue(adminRecord as never);
      const update = jest.spyOn(adminRecord, 'update').mockImplementation(async (values) => { Object.assign(adminRecord, values); return adminRecord; });
      const deactivated = await request(app).delete(`/api/v1/${config.path}/${recordId}`).set(auth(admin));
      expect(deactivated.status).toBe(204);
      expect(update).toHaveBeenNthCalledWith(1, { isActive: false }, expect.objectContaining({ transaction: expect.any(Object) }));
      const deleteTransaction = (update.mock.calls[0][1] as { transaction: object }).transaction;
      expect((jest.mocked(AuditLog.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(deleteTransaction);
      expect((jest.mocked(OutboxEvent.create).mock.calls[0][1] as { transaction: object }).transaction).toBe(deleteTransaction);
      expect(adminRecord.isActive).toBe(false);
      expect(jest.spyOn(adminRecord, 'destroy')).not.toHaveBeenCalled();

      const reactivated = await request(app).patch(`/api/v1/${config.path}/${recordId}`).set(auth(admin)).send({ isActive: true });
      expect(reactivated.status).toBe(200);
      expect(update).toHaveBeenNthCalledWith(2, { isActive: true }, expect.objectContaining({ transaction: expect.any(Object) }));
      const reactivateTransaction = (update.mock.calls[1][1] as { transaction: object }).transaction;
      expect((jest.mocked(AuditLog.create).mock.calls[1][1] as { transaction: object }).transaction).toBe(reactivateTransaction);
      expect((jest.mocked(OutboxEvent.create).mock.calls[1][1] as { transaction: object }).transaction).toBe(reactivateTransaction);
      expect(adminRecord.isActive).toBe(true);
      expect(partnerFields.paymentTermsDays).toBe(priorPaymentTermsDays);
      expect(partnerFields.creditLimit).toBe(priorCreditLimit);
    });
  });
};

runPartnerApiTests({
  label: 'Supplier', path: 'suppliers', resource: 'supplier', model: Supplier as unknown as ModelStatic<Model>,
  makeRecord: makeSupplier, createBody: validSupplier,
  expectedNormalized: { code: 'ACME-001', name: 'Acme Supplies', email: 'buying@acme.example', companyName: 'Acme Ltd' },
});

runPartnerApiTests({
  label: 'Customer', path: 'customers', resource: 'customer', model: Customer as unknown as ModelStatic<Model>,
  makeRecord: makeCustomer, createBody: validCustomer,
  expectedNormalized: { code: 'CUST-001', name: 'Customer One', email: 'sales@customer.example', companyName: 'Customer Co', creditLimit: '1234567890123.45' },
});
