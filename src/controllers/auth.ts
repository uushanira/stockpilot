import { NextFunction, Request, Response } from 'express';
import { authenticateUser, registerUser } from '../services/auth';

export const register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await registerUser(req.body);
    res.status(201).json({ status: 'ok', data: { user } });
  } catch (error) {
    next(error);
  }
};

export const login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await authenticateUser(req.body.email, req.body.password);
    res.status(200).json({ status: 'ok', data: result });
  } catch (error) {
    next(error);
  }
};
