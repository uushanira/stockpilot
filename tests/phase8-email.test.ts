import { AuditLog, NotificationDelivery } from '../src/models/phase8';
import { lowStockEmail, overdueInvoiceEmail, sendEmail, setEmailTransportForTests } from '../src/services/email';
import { recordAuditLog } from '../src/services/outbox';
import { sendNotificationEmail } from '../src/services/notifications';
import { csvCell } from '../src/controllers/phase8-data';

describe('Phase 8 email and audit safety', () => {
  afterEach(() => { setEmailTransportForTests(undefined); jest.restoreAllMocks(); });

  it('escapes dynamic values in low-stock and overdue invoice HTML templates', () => {
    expect(lowStockEmail({ product: '<Bolt>', code: 'A&1', warehouse: 'Main"', physical: 1, reserved: 0, available: 1, reorderLevel: 4 }).html)
      .toContain('&lt;Bolt&gt;');
    expect(overdueInvoiceEmail({ invoice: 'INV-1', customer: '<Customer>', dueDate: '2026-01-01', total: '10.00', paid: '0.00', balance: '10.00', currency: 'OMR', daysOverdue: 2 }).html)
      .toContain('&lt;Customer&gt;');
  });

  it('uses a mock transport and returns delivery acknowledgement', async () => {
    const sendMail = jest.fn().mockResolvedValue({ messageId: 'mock-message' });
    setEmailTransportForTests({ sendMail });
    await expect(sendEmail('manager@example.test', 'Stock alert', 'plain body', '<p>safe</p>')).resolves.toEqual({ messageId: 'mock-message' });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'manager@example.test', text: 'plain body', html: '<p>safe</p>' }));
  });

  it('records failed email attempts for BullMQ retry and skips already sent deliveries', async () => {
    const delivery = {
      id: 'delivery-1', status: 'PENDING', attempts: 0, recipient: 'manager@example.test',
      notification: { title: 'Alert', message: 'Safe message' },
      update: jest.fn(async function (this: { attempts: number }, values: { attempts?: number }) { if (values.attempts !== undefined) this.attempts = values.attempts; }),
    };
    jest.spyOn(NotificationDelivery, 'findByPk').mockResolvedValue(delivery as never);
    setEmailTransportForTests({ sendMail: jest.fn().mockRejectedValue(new Error('transport unavailable')) });
    await expect(sendNotificationEmail('delivery-1')).rejects.toThrow('transport unavailable');
    expect(delivery.update).toHaveBeenNthCalledWith(1, { attempts: 1 });
    expect(delivery.update).toHaveBeenNthCalledWith(2, { status: 'FAILED', errorMessage: 'Error' });
    delivery.status = 'SENT';
    delivery.update.mockClear();
    await sendNotificationEmail('delivery-1');
    expect(delivery.update).not.toHaveBeenCalled();
  });

  it('removes sensitive audit fields recursively', async () => {
    const create = jest.spyOn(AuditLog, 'create').mockImplementation(async (values) => AuditLog.build(values as never));
    await recordAuditLog({ action: 'UPDATE', entityType: 'user', entityId: '00000000-0000-4000-8000-000000000001', newValues: { displayName: 'A', passwordHash: 'bad', nested: { smtpPassword: 'bad', role: 'Manager' } } }, {} as never);
    expect(create.mock.calls[0][0]).toMatchObject({ newValues: { displayName: 'A', nested: { role: 'Manager' } } });
    expect((create.mock.calls[0][0] as { createdAt: Date }).createdAt).toBeInstanceOf(Date);
  });

  it('writes the audit timestamp and keeps the audit row in the mutation transaction', async () => {
    const transaction = { id: 'transaction-1' } as never;
    const create = jest.spyOn(AuditLog, 'create').mockImplementation(async (values) => AuditLog.build(values as never));
    await recordAuditLog({ action: 'CREATE', entityType: 'category', entityId: '00000000-0000-4000-8000-000000000001' }, transaction);
    expect((create.mock.calls[0][0] as { createdAt: Date }).createdAt).toBeInstanceOf(Date);
    expect((create.mock.calls[0][1] as { transaction: unknown }).transaction).toBe(transaction);
  });

  it('provides a timestamp when an audit model instance is built directly', () => {
    const audit = AuditLog.build({ action: 'CREATE', entityType: 'category', entityId: '00000000-0000-4000-8000-000000000001' });
    expect(audit.createdAt).toBeInstanceOf(Date);
  });

  it('quotes CSV cells and neutralizes formulas, including leading whitespace', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe("\"'=SUM(A1:A2)\"");
    expect(csvCell('  @cmd')).toBe("\"'  @cmd\"");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
  });
});
