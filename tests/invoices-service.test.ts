import { Op } from 'sequelize';
import { Invoice, InvoicePayment } from '../src/models';
import { calculateInvoiceLine, InvoiceError, listInvoices, recordInvoicePayment } from '../src/services/invoices';
import { sequelize } from '../src/config/database';
import { formatCurrencyAmount, formatPersistedCurrencyAmount, parseCurrencyAmount, parsePersistedCurrencyAmount, roundDecimalToCurrency } from '../src/services/currency-money';
import { invoiceListQuerySchema } from '../src/validators/billing';

const source = {
  salesShipmentItemId: 'd1000000-0000-4000-8000-000000000001',
  productId: 'd1000000-0000-4000-8000-000000000002',
  productName: 'Widget', productCode: 'WID-1', taxRateId: null,
  taxName: 'VAT', taxRate: '7.5000', quantity: 2, unitPrice: '10.00',
};

describe('Invoice money and query services', () => {
  afterEach(() => jest.restoreAllMocks());

  it('uses half-up currency rounding and each currency minor unit precision', () => {
    expect(roundDecimalToCurrency('1.005', 'USD')).toBe(101n);
    expect(formatCurrencyAmount(roundDecimalToCurrency('1.50', 'JPY'), 'JPY')).toBe('2');
    expect(formatCurrencyAmount(roundDecimalToCurrency('1.234', 'OMR'), 'OMR')).toBe('1.234');
    expect(parseCurrencyAmount('12.34', 'USD')).toBe(1234n);
    expect(() => parseCurrencyAmount('1.001', 'USD')).toThrow(/decimal places/);
    expect(() => parseCurrencyAmount('1.00', 'XXX')).toThrow(/Unsupported currency/);
  });

  it('normalizes MySQL decimal scale padding exactly at each currency precision', () => {
    expect(formatPersistedCurrencyAmount('19.350', 'USD')).toBe('19.35');
    expect(formatPersistedCurrencyAmount('20.000', 'USD')).toBe('20.00');
    expect(formatPersistedCurrencyAmount('19.350', 'OMR')).toBe('19.350');
    expect(formatPersistedCurrencyAmount('19.350', 'KWD')).toBe('19.350');
    expect(formatPersistedCurrencyAmount('20.000', 'JPY')).toBe('20');
    expect(parsePersistedCurrencyAmount('20.000', 'USD')).toBe(2000n);
    expect(() => parsePersistedCurrencyAmount('19.351', 'USD')).toThrow(/non-zero digits/);
    expect(() => parsePersistedCurrencyAmount('20.001', 'JPY')).toThrow(/non-zero digits/);
    expect(() => parseCurrencyAmount('19.350', 'USD')).toThrow(/decimal places/);
  });

  it('calculates discounts before tax and rounds tax per line half-up', () => {
    const line = calculateInvoiceLine(source, 'USD', {
      salesShipmentItemId: source.salesShipmentItemId,
      discountType: 'PERCENTAGE' as never,
      discountValue: '10.0000',
    });
    expect(line).toMatchObject({
      unitPrice: '10.00', discountAmount: '2.00', taxableAmount: '18.00',
      taxAmount: '1.35', lineTotal: '19.35',
    });
    expect(() => calculateInvoiceLine(source, 'USD', {
      salesShipmentItemId: source.salesShipmentItemId,
      discountType: 'FIXED' as never,
      discountValue: '25.00',
    })).toThrow(/exceeds line subtotal/);
    const zeroTax = calculateInvoiceLine({ ...source, taxRate: '0.0000', taxName: 'Zero rated' }, 'USD');
    expect(zeroTax.taxAmount).toBe('0.00');
  });

  it('builds symbol-aware overdue filters and paginated search queries', async () => {
    const find = jest.spyOn(Invoice, 'findAndCountAll').mockResolvedValue({ count: 0, rows: [] } as never);
    const query = invoiceListQuerySchema.parse({ overdue: 'true', status: 'ISSUED', search: 'inv-2026', page: '2', pageSize: '9' });
    await listInvoices(query);
    const options = find.mock.calls[0][0] as { where: Record<PropertyKey, unknown>; limit: number; offset: number };
    const filters = options.where[Op.and] as Array<Record<PropertyKey, unknown>>;
    expect(filters).toContainEqual({ status: 'ISSUED' });
    expect(filters.some((filter) => Object.prototype.hasOwnProperty.call(filter, 'attribute') && (filter as { logic: Record<PropertyKey, unknown> }).logic[Op.like] === '%inv-2026%')).toBe(true);
    const overdue = filters.find((filter) => Object.prototype.hasOwnProperty.call(filter, Op.and)) as { [Op.and]: Array<Record<string, unknown>> };
    expect(overdue[Op.and]).toEqual(expect.arrayContaining([
      { status: { [Op.in]: ['ISSUED', 'PARTIALLY_PAID'] } },
      { balanceAmount: { [Op.gt]: '0' } },
    ]));
    expect(options).toMatchObject({ limit: 9, offset: 9 });
  });

  it('rejects invalid payments and idempotency keys before database access', async () => {
    const lookup = jest.spyOn(InvoicePayment, 'findOne').mockResolvedValue(null);
    const transaction = jest.spyOn(sequelize, 'transaction');
    const requests = [
      [{ amount: '0', currency: 'USD', paymentMethod: 'CASH' }, 'billing-payment-0'],
      [{ amount: '-1.00', currency: 'USD', paymentMethod: 'CASH' }, 'billing-payment-1'],
      [{ amount: '1.001', currency: 'USD', paymentMethod: 'CASH' }, 'billing-payment-2'],
      [{ amount: '1.00', currency: 'XXX', paymentMethod: 'CASH' }, 'billing-payment-3'],
      [{ amount: '1.00', currency: 'USD', paymentMethod: 'CASH' }, 'bad key'],
    ] as const;
    for (const [body, key] of requests) {
      await expect(recordInvoicePayment('d1000000-0000-4000-8000-000000000009', body as never, 'd1000000-0000-4000-8000-000000000010', key))
        .rejects.toBeInstanceOf(InvoiceError);
    }
    expect(lookup).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });
});
