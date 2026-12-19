import jwt from 'jsonwebtoken';
import request from 'supertest';
import { Op } from 'sequelize';
import app from '../src/app';
import { env } from '../src/config/env';
import { Notification, NotificationDelivery, User } from '../src/models';
import { UserRole } from '../src/models/user-role';

const userId = '55555555-5555-4555-8555-555555555555';
const notificationId = '66666666-6666-4666-8666-666666666666';
const tokenFor = (role: UserRole, id = userId): string => {
  jest.spyOn(User, 'findByPk').mockResolvedValue(User.build({ id, name: 'API tester', email: 'api@example.test', passwordHash: 'not-used', role }));
  return jwt.sign({ role }, env.JWT_SECRET, { subject: id, expiresIn: '1h' });
};
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Phase 8 API authorization and notification ownership', () => {
  afterEach(() => jest.restoreAllMocks());

  it('filters notifications by the authenticated owner and returns bounded pagination', async () => {
    const token = tokenFor(UserRole.Staff);
    jest.spyOn(Notification, 'findAndCountAll').mockResolvedValue({ count: 1, rows: [] } as never);
    jest.spyOn(NotificationDelivery, 'findAll').mockResolvedValue([]);
    const response = await request(app).get('/api/v1/notifications').query({ type: 'LOW_STOCK', read: 'false', page: '2', pageSize: '5' }).set(auth(token));
    expect(response.status).toBe(200);
    const where = (Notification.findAndCountAll as jest.Mock).mock.calls[0][0].where;
    expect(where).toMatchObject({ userId, type: 'LOW_STOCK', isRead: false });
    expect((Notification.findAndCountAll as jest.Mock).mock.calls[0][0]).toMatchObject({ limit: 5, offset: 5 });
  });

  it('does not mark another user notification as read', async () => {
    const token = tokenFor(UserRole.Staff);
    const update = jest.spyOn(Notification, 'update').mockResolvedValue([0] as never);
    const response = await request(app).patch(`/api/v1/notifications/${notificationId}/read`).set(auth(token));
    expect(response.status).toBe(404);
    const where = update.mock.calls[0][1].where as Record<PropertyKey, unknown>;
    expect(where[Op.and]).toContainEqual({ id: notificationId, userId });
  });

  it('denies Staff financial dashboards and reports and denies Manager audit access', async () => {
    const staff = tokenFor(UserRole.Staff);
    expect((await request(app).get('/api/v1/dashboard/payment-summary').set(auth(staff))).status).toBe(403);
    jest.restoreAllMocks();
    const staffAgain = tokenFor(UserRole.Staff);
    expect((await request(app).get('/api/v1/reports/invoices').set(auth(staffAgain))).status).toBe(403);
    jest.restoreAllMocks();
    const manager = tokenFor(UserRole.Manager);
    expect((await request(app).get('/api/v1/audit-logs').set(auth(manager))).status).toBe(403);
  });

  it('validates notification date ranges and enforces report pagination limits', async () => {
    const manager = tokenFor(UserRole.Manager);
    const invalidDate = await request(app).get('/api/v1/notifications').query({ startDate: '2026-12-10T00:00:00.000Z', endDate: '2026-12-01T00:00:00.000Z' }).set(auth(manager));
    expect(invalidDate.status).toBe(400);
    jest.restoreAllMocks();
    const managerAgain = tokenFor(UserRole.Manager);
    const oversized = await request(app).get('/api/v1/reports/inventory?format=csv&pageSize=1001').set(auth(managerAgain));
    expect(oversized.status).toBe(400);
  });
});
