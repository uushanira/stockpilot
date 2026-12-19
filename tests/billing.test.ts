import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app';
import { env } from '../src/config/env';
import { User } from '../src/models/user';
import { UserRole } from '../src/models/user-role';
import { InvoicePayment } from '../src/models/invoice-payment';
import * as settingsService from '../src/services/billing-settings';
import * as invoicesService from '../src/services/invoices';

const userId = 'e1000000-0000-4000-8000-000000000001';
const invoiceId = 'e1000000-0000-4000-8000-000000000002';
const shipmentId = 'e1000000-0000-4000-8000-000000000003';
const shipmentItemId = 'e1000000-0000-4000-8000-000000000004';
const tokenFor = (role: UserRole) => {
  jest.spyOn(User, 'findByPk').mockResolvedValue(User.build({ id: userId, name: 'Billing User', email: 'billing@example.test', passwordHash: 'unused', role }));
  return jwt.sign({ role }, env.JWT_SECRET, { subject: userId, expiresIn: '1h' });
};
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Billing API authorization and validation', () => {
  afterEach(() => jest.restoreAllMocks());

  it('allows reads of company settings and tax rates but restricts settings writes to Admin', async () => {
    const getSettings = jest.spyOn(settingsService, 'getCompanySettings').mockResolvedValue({ companyName: 'StockPilot Ltd' } as never);
    const taxList = jest.spyOn(settingsService, 'listTaxRates').mockResolvedValue({ taxRates: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } } as never);
    const manager = tokenFor(UserRole.Manager);
    expect((await request(app).get('/api/v1/company-settings').set(auth(manager))).status).toBe(200);
    const managerReadRates = tokenFor(UserRole.Manager);
    expect((await request(app).get('/api/v1/tax-rates').set(auth(managerReadRates))).status).toBe(200);
    const managerWrite = tokenFor(UserRole.Manager);
    expect((await request(app).patch('/api/v1/company-settings').set(auth(managerWrite)).send({ companyName: 'Nope' })).status).toBe(403);
    expect(getSettings).toHaveBeenCalled();
    expect(taxList).toHaveBeenCalled();
  });

  it('limits tax rate creation to Admin and validates rate range', async () => {
    const manager = tokenFor(UserRole.Manager);
    expect((await request(app).post('/api/v1/tax-rates').set(auth(manager)).send({ name: 'VAT', rate: '5' })).status).toBe(403);
    const admin = tokenFor(UserRole.Admin);
    expect((await request(app).post('/api/v1/tax-rates').set(auth(admin)).send({ name: 'VAT', rate: '101' })).status).toBe(400);
  });

  it('lets Managers create and issue invoices while Staff can only read', async () => {
    const generate = jest.spyOn(invoicesService, 'generateInvoice').mockResolvedValue({ id: invoiceId, status: 'DRAFT' } as never);
    const manager = tokenFor(UserRole.Manager);
    const create = await request(app).post('/api/v1/invoices').set(auth(manager)).send({ salesShipmentId: shipmentId });
    expect(create.status).toBe(201);
    expect(generate).toHaveBeenCalledWith({ salesShipmentId: shipmentId }, userId);

    jest.restoreAllMocks();
    const staff = tokenFor(UserRole.Staff);
    jest.spyOn(invoicesService, 'getInvoice').mockResolvedValue({ id: invoiceId, status: 'ISSUED' } as never);
    expect((await request(app).get(`/api/v1/invoices/${invoiceId}`).set(auth(staff))).status).toBe(200);
    const staffWrite = tokenFor(UserRole.Staff);
    expect((await request(app).post(`/api/v1/invoices/${invoiceId}/issue`).set(auth(staffWrite))).status).toBe(403);
  });

  it('validates discounts and idempotent payment requests', async () => {
    const manager = tokenFor(UserRole.Manager);
    const duplicateDiscounts = await request(app).post('/api/v1/invoices').set(auth(manager)).send({
      salesShipmentId: shipmentId,
      discounts: [
        { salesShipmentItemId: shipmentItemId, discountType: 'FIXED', discountValue: '1.00' },
        { salesShipmentItemId: shipmentItemId, discountType: 'PERCENTAGE', discountValue: '10' },
      ],
    });
    expect(duplicateDiscounts.status).toBe(400);
    const invalidPayment = await request(app).post(`/api/v1/invoices/${invoiceId}/payments`).set(auth(manager))
      .set('Idempotency-Key', 'billing-payment-1').send({ amount: '0', currency: 'USD', paymentMethod: 'CASH' });
    expect(invalidPayment.status).toBe(400);
    const missingKey = await request(app).post(`/api/v1/invoices/${invoiceId}/payments`).set(auth(manager))
      .send({ amount: '1.00', currency: 'USD', paymentMethod: 'CASH' });
    expect(missingKey.status).toBe(400);
  });

  it('rejects invalid payment amounts before any payment database lookup', async () => {
    const manager = tokenFor(UserRole.Manager);
    const lookup = jest.spyOn(InvoicePayment, 'findOne').mockResolvedValue(null);
    const invalidPayments = [
      { amount: '0', currency: 'USD', paymentMethod: 'CASH' },
      { amount: '-1.00', currency: 'USD', paymentMethod: 'CASH' },
      { amount: '1.2.3', currency: 'USD', paymentMethod: 'CASH' },
      { amount: '1.001', currency: 'USD', paymentMethod: 'CASH' },
      { amount: '1.00', currency: 'XXX', paymentMethod: 'CASH' },
    ];
    for (const body of invalidPayments) {
      const response = await request(app).post(`/api/v1/invoices/${invoiceId}/payments`).set(auth(manager))
        .set('Idempotency-Key', 'billing-payment-invalid').send(body);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ status: 'error' });
    }
    expect(lookup).not.toHaveBeenCalled();
  });

  it('rejects malformed idempotency keys before any payment database lookup', async () => {
    const manager = tokenFor(UserRole.Manager);
    const lookup = jest.spyOn(InvoicePayment, 'findOne').mockResolvedValue(null);
    const response = await request(app).post(`/api/v1/invoices/${invoiceId}/payments`).set(auth(manager))
      .set('Idempotency-Key', 'bad key').send({ amount: '1.00', currency: 'USD', paymentMethod: 'CASH' });
    expect(response.status).toBe(400);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('requires Admin for invoice cancellation and serves payment reads to Staff', async () => {
    const manager = tokenFor(UserRole.Manager);
    expect((await request(app).post(`/api/v1/invoices/${invoiceId}/cancel`).set(auth(manager))).status).toBe(403);
    const list = jest.spyOn(invoicesService, 'listAllInvoicePayments').mockResolvedValue({ payments: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } } as never);
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).get('/api/v1/invoice-payments').set(auth(staff))).status).toBe(200);
    expect(list).toHaveBeenCalled();
  });
});
