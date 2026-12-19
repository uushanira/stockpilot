import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env';
import { User } from '../models/user';
import { setRequestActor } from '../services/request-context';

export const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const authorization = /^Bearer\s+(\S+)$/i.exec(req.header('authorization') ?? '');
  if (!authorization) {
    res.status(401).json({ status: 'error', message: 'Authentication required' });
    return;
  }
  const token = authorization[1];

  let payload: JwtPayload;
  try {
    const verified = jwt.verify(token, env.JWT_SECRET);
    if (typeof verified === 'string') throw new Error('Invalid token payload');
    payload = verified;
  } catch {
    res.status(401).json({ status: 'error', message: 'Invalid or expired access token' });
    return;
  }

  if (typeof payload.sub !== 'string') {
    res.status(401).json({ status: 'error', message: 'Invalid or expired access token' });
    return;
  }
  try {
    const user = await User.findByPk(payload.sub);
    if (!user) {
      res.status(401).json({ status: 'error', message: 'Invalid or expired access token' });
      return;
    }
    req.auth = { userId: user.id, role: user.role };
    setRequestActor(user.id);
    next();
  } catch (error) {
    next(error);
  }
};
