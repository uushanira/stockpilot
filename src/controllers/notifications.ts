import { NextFunction, Request, Response } from 'express';
import { Op, literal } from 'sequelize';
import { Notification, NotificationPreference } from '../models/phase8';
import { NotificationDelivery } from '../models/phase8';
import { sequelize } from '../config/database';

export const listNotifications = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const q = res.locals.validatedQuery as { page: number; pageSize: number; type?: string; read?: string; startDate?: string; endDate?: string };
    const where: Record<string, unknown> = { userId: req.auth!.userId, id: { [Op.in]: literal("(SELECT notification_id FROM notification_deliveries WHERE channel = 'IN_APP')") } };
    if (q.type) where.type = q.type;
    if (q.read !== undefined) where.isRead = q.read === 'true';
    if (q.startDate || q.endDate) where.createdAt = { ...(q.startDate ? { [Op.gte]: new Date(q.startDate) } : {}), ...(q.endDate ? { [Op.lte]: new Date(q.endDate) } : {}) };
    const result = await Notification.findAndCountAll({ where, limit: q.pageSize, offset: (q.page - 1) * q.pageSize, order: [['createdAt', 'DESC'], ['id', 'DESC']] });
    const ids = result.rows.map((row) => row.id);
    const deliveries = ids.length ? await NotificationDelivery.findAll({ where: { notificationId: { [Op.in]: ids } }, attributes: ['id', 'notificationId', 'channel', 'status', 'attempts', 'sentAt', 'errorMessage', 'createdAt'], order: [['createdAt', 'ASC'], ['id', 'ASC']] }) : [];
    const byNotification = new Map<string, NotificationDelivery[]>();
    for (const delivery of deliveries) byNotification.set(delivery.notificationId, [...(byNotification.get(delivery.notificationId) ?? []), delivery]);
    res.json({ status: 'ok', data: { items: result.rows.map((row) => ({ ...row.toJSON(), deliveryHistory: byNotification.get(row.id) ?? [] })), pagination: { page: q.page, pageSize: q.pageSize, total: result.count } } });
  } catch (e) { next(e); }
};
export const unreadCount = async (req: Request, res: Response, next: NextFunction): Promise<void> => { try { res.json({ status: 'ok', data: { count: await Notification.count({ where: { userId: req.auth!.userId, isRead: false, id: { [Op.in]: literal("(SELECT notification_id FROM notification_deliveries WHERE channel = 'IN_APP')") } } }) } }); } catch (e) { next(e); } };
export const getPreferences = async (req: Request, res: Response, next: NextFunction): Promise<void> => { try { res.json({ status: 'ok', data: await NotificationPreference.findAll({ where: { userId: req.auth!.userId }, order: [['notificationType', 'ASC']] }) }); } catch (e) { next(e); } };
export const updatePreferences = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await sequelize.transaction(async (transaction) => {
      const rows: NotificationPreference[] = [];
      for (const p of req.body.preferences as Array<{ notificationType: string; emailEnabled: boolean; inAppEnabled: boolean }>) {
        const [row] = await NotificationPreference.findOrCreate({ where: { userId: req.auth!.userId, notificationType: p.notificationType }, defaults: { ...p, userId: req.auth!.userId }, transaction });
        await row.update({ emailEnabled: p.emailEnabled, inAppEnabled: p.inAppEnabled }, { transaction });
        rows.push(row);
      }
      return rows;
    });
    res.json({ status: 'ok', data: result });
  } catch (e) { next(e); }
};
export const markRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => { try { const [count] = await Notification.update({ isRead: true, readAt: new Date() }, { where: { [Op.and]: [{ id: req.params.id, userId: req.auth!.userId }, { id: { [Op.in]: literal("(SELECT notification_id FROM notification_deliveries WHERE channel = 'IN_APP')") } }] } }); if (!count) { res.status(404).json({ status: 'error', message: 'Notification not found' }); return; } res.json({ status: 'ok', data: { updated: true } }); } catch (e) { next(e); } };
export const markAllRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => { try { const [count] = await Notification.update({ isRead: true, readAt: new Date() }, { where: { userId: req.auth!.userId, isRead: false, id: { [Op.in]: literal("(SELECT notification_id FROM notification_deliveries WHERE channel = 'IN_APP')") } } }); res.json({ status: 'ok', data: { updated: count } }); } catch (e) { next(e); } };
