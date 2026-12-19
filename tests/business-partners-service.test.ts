import { Op, UniqueConstraintError } from 'sequelize';
import { Customer } from '../src/models/customer';
import { Supplier } from '../src/models/supplier';
import { sequelize } from '../src/config/database';
import { mockPhase8Persistence } from './support/phase8-persistence';
import { deactivateCustomer, getCustomer } from '../src/services/customers';
import { createSupplier, listSuppliers } from '../src/services/suppliers';
import {
  adminUpdateCustomerSchema,
  adminUpdateSupplierSchema,
  createCustomerSchema,
  createSupplierSchema,
} from '../src/validators/business-partner';

describe('business partner validation defaults and PATCH behavior', () => {
  it('keeps supplier and customer creation defaults', () => {
    expect(createSupplierSchema.parse({ code: 'SUP-1', name: 'Supplier' }).paymentTermsDays).toBe(0);
    expect(createCustomerSchema.parse({ code: 'CUS-1', name: 'Customer' })).toMatchObject({ paymentTermsDays: 0, creditLimit: '0.00' });
  });

  it('does not add omitted creation defaults to PATCH updates', () => {
    expect(adminUpdateSupplierSchema.parse({ isActive: true })).toEqual({ isActive: true });
    expect(adminUpdateCustomerSchema.parse({ isActive: true })).toEqual({ isActive: true });
  });

  it('accepts explicit zero and false values in PATCH updates', () => {
    expect(adminUpdateSupplierSchema.parse({ paymentTermsDays: 0, isActive: false })).toEqual({ paymentTermsDays: 0, isActive: false });
    expect(adminUpdateCustomerSchema.parse({ paymentTermsDays: 0, creditLimit: '0', isActive: false })).toEqual({ paymentTermsDays: 0, creditLimit: '0.00', isActive: false });
    expect(adminUpdateSupplierSchema.parse({ phone: null })).toEqual({ phone: null });
  });
});

const supplierId = 'e0000000-0000-4000-8000-000000000001';
const makeSupplier = () => Supplier.build({
  id: supplierId, code: 'SUP-001', name: 'Supplier', companyName: null, contactPerson: null, email: null,
  phone: null, address: null, city: null, state: null, country: 'Oman', postalCode: null,
  taxRegistrationNumber: 'TAX-SHARED', paymentTermsDays: 0, notes: null, isActive: true,
  createdAt: new Date(), updatedAt: new Date(),
});
const makeCustomer = () => Customer.build({
  id: supplierId, code: 'CUS-001', name: 'Customer', companyName: null, contactPerson: null, email: null,
  phone: null, address: null, city: null, state: null, country: 'Oman', postalCode: null,
  taxRegistrationNumber: 'TAX-SHARED', paymentTermsDays: 0, creditLimit: '9007199254740.99', notes: null,
  isActive: true, createdAt: new Date(), updatedAt: new Date(),
});

describe('Business partner services', () => {
  beforeEach(() => {
    mockPhase8Persistence();
  });
  afterEach(() => jest.restoreAllMocks());

  it('blocks unexpected MySQL access in mocked tests', async () => {
    await expect(sequelize.connectionManager.getConnection({} as never)).rejects.toThrow('Unexpected MySQL access in a mocked test');
  });

  it('builds Symbol-aware search, country, status and pagination filters', async () => {
    const inactive = makeSupplier();
    inactive.isActive = false;
    const find = jest.spyOn(Supplier, 'findAndCountAll').mockResolvedValue({ count: 11, rows: [inactive] } as never);
    const inactivePage = await listSuppliers({ search: 'north', country: 'Oman', isActive: false, page: 2, pageSize: 10 });
    expect((inactivePage.suppliers as Array<{ isActive: boolean }>)[0].isActive).toBe(false);
    expect(inactivePage.pagination).toEqual({ page: 2, pageSize: 10, total: 11, totalPages: 2 });
    const options = find.mock.calls[0][0] as { where: { [Op.and]: Array<Record<PropertyKey, unknown>> }; limit: number; offset: number };
    expect(options.where[Op.and]).toContainEqual({ isActive: false });
    expect(options.where[Op.and]).toContainEqual({ country: 'Oman' });
    const orFilter = options.where[Op.and].find((condition) => Object.prototype.hasOwnProperty.call(condition, Op.or)) as { [Op.or]: Array<{ logic: { [Op.like]: string } }> };
    expect(orFilter[Op.or]).toHaveLength(4);
    expect(orFilter[Op.or].map((condition) => condition.logic[Op.like])).toEqual(Array(4).fill('%north%'));
    expect(options).toMatchObject({ limit: 10, offset: 10 });

    find.mockResolvedValue({ count: 1, rows: [makeSupplier()] } as never);
    const active = await listSuppliers({ search: 'north', country: 'Oman', isActive: true, page: 1, pageSize: 10 });
    expect((active.suppliers as Array<{ isActive: boolean }>)[0].isActive).toBe(true);
    const activeOptions = find.mock.calls[1][0] as { where: { [Op.and]: Array<Record<PropertyKey, unknown>> } };
    expect(activeOptions.where[Op.and]).toContainEqual({ isActive: true });
  });

  it('maps duplicate supplier codes to a conflict', async () => {
    jest.spyOn(Supplier, 'create').mockRejectedValue(new UniqueConstraintError({ errors: [], fields: { code: 'SUP-001' } }));
    await expect(createSupplier({ code: 'SUP-001', name: 'Supplier' })).rejects.toMatchObject({ statusCode: 409 });
  });

  it('returns customer credit as a decimal string without precision loss', async () => {
    jest.spyOn(Customer, 'findByPk').mockResolvedValue(makeCustomer());
    const customer = await getCustomer(supplierId);
    expect(customer.creditLimit).toBe('9007199254740.99');
    expect(typeof customer.creditLimit).toBe('string');
  });

  it('deactivates customers logically without deleting the record', async () => {
    const customer = makeCustomer();
    jest.spyOn(Customer, 'findByPk').mockResolvedValue(customer);
    const update = jest.spyOn(customer, 'update').mockImplementation(async (values) => { Object.assign(customer, values); return customer; });
    const destroy = jest.spyOn(customer, 'destroy');
    await deactivateCustomer(supplierId);
    expect(update).toHaveBeenCalledWith({ isActive: false }, expect.objectContaining({ transaction: expect.any(Object) }));
    expect(customer.isActive).toBe(false);
    expect(destroy).not.toHaveBeenCalled();
  });
});
