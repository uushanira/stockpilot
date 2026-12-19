import { NextFunction, Request, Response } from 'express';
import { toPublicUser, User } from '../models/user';

export const getProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await User.findByPk(req.auth!.userId);
    if (!user) {
      res.status(404).json({ status: 'error', message: 'User not found' });
      return;
    }
    res.status(200).json({ status: 'ok', data: { user: toPublicUser(user) } });
  } catch (error) {
    next(error);
  }
};

export const listUsers = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const users = await User.findAll({ order: [['createdAt', 'ASC']] });
    res.status(200).json({ status: 'ok', data: { users: users.map(toPublicUser) } });
  } catch (error) {
    next(error);
  }
};
