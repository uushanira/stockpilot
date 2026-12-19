import { Op } from 'sequelize';
import { sequelize } from '../src/config/database';
import { Inventory, Notification, NotificationDelivery, NotificationPreference, User } from '../src/models';
import { reconcileLowStockInventory, createOverdueInvoiceReminders } from '../src/services/notifications';

const inventoryId = '11111111-1111-4111-8111-111111111111';
const tx = { LOCK: { UPDATE: 'UPDATE' } } as never;
const user = User.build({ id: '22222222-2222-4222-8222-222222222222', name: 'Manager', email: 'manager@example.test', passwordHash: 'unused', role: 'Manager' as never });

describe('Phase 8 notification rules', () => {
  afterEach(() => jest.restoreAllMocks());

  it('creates one low-stock alert with physical, reserved and available quantities', async () => {
    jest.spyOn(sequelize, 'transaction').mockImplementation(((callback: (transaction: unknown) => Promise<unknown>) => callback(tx)) as never);
    jest.spyOn(Inventory, 'findByPk').mockResolvedValue({ id: inventoryId, quantity: 3, reservedQuantity: 2, reorderLevel: 3, product: { name: 'Bolt', sku: 'B-1' }, warehouse: { name: 'Main' } } as never);
    jest.spyOn(Notification, 'findOne').mockResolvedValue(null);
    jest.spyOn(Notification, 'count').mockResolvedValue(0);
    jest.spyOn(User, 'findAll').mockResolvedValue([user]);
    jest.spyOn(NotificationPreference, 'findOne').mockResolvedValue(null);
    jest.spyOn(NotificationDelivery, 'findOne').mockResolvedValue(null);
    const notificationCreate = jest.spyOn(Notification, 'create').mockImplementation(async (values) => Notification.build({ id: '33333333-3333-4333-8333-333333333333', ...values } as never));
    const deliveryCreate = jest.spyOn(NotificationDelivery, 'create').mockImplementation(async (values) => NotificationDelivery.build({ id: '44444444-4444-4444-8444-444444444444', ...values } as never));

    await reconcileLowStockInventory(inventoryId);
    expect(notificationCreate).toHaveBeenCalledWith(expect.objectContaining({ type: 'LOW_STOCK', message: expect.stringContaining('physical 3, reserved 2, available 1, reorder level 3') }), { transaction: tx });
    expect(deliveryCreate).toHaveBeenCalledWith(expect.objectContaining({ channel: 'IN_APP', status: 'SENT', deduplicationKey: expect.stringContaining(inventoryId) }), { transaction: tx });
  });

  it('does not reissue an alert while the same low-stock condition remains active', async () => {
    jest.spyOn(sequelize, 'transaction').mockImplementation(((callback: (transaction: unknown) => Promise<unknown>) => callback(tx)) as never);
    jest.spyOn(Inventory, 'findByPk').mockResolvedValue({ id: inventoryId, quantity: 1, reservedQuantity: 0, reorderLevel: 3 } as never);
    jest.spyOn(Notification, 'findOne').mockResolvedValue({ type: 'LOW_STOCK' } as never);
    const create = jest.spyOn(Notification, 'create');
    await reconcileLowStockInventory(inventoryId);
    expect(create).not.toHaveBeenCalled();
  });

  it('queries only overdue issued or partially paid invoices with a positive balance', async () => {
    const find = jest.spyOn((await import('../src/models')).Invoice, 'findAll').mockResolvedValue([]);
    await expect(createOverdueInvoiceReminders(7)).resolves.toBe(0);
    const where = find.mock.calls[0][0]?.where as Record<PropertyKey, unknown>;
    expect(where.status).toEqual({ [Op.in]: ['ISSUED', 'PARTIALLY_PAID'] });
    expect(where.dueDate).toEqual({ [Op.lt]: expect.any(Date) });
    expect(where.balanceAmount).toEqual({ [Op.gt]: '0' });
  });
});
