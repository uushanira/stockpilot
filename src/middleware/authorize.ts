import { RequestHandler } from 'express';
import { UserRole } from '../models/user';

export const authorize = (...roles: UserRole[]): RequestHandler => (req, res, next) => {
  if (!req.auth) {
    res.status(401).json({ status: 'error', message: 'Authentication required' });
    return;
  }
  if (!roles.includes(req.auth.role)) {
    res.status(403).json({ status: 'error', message: 'You do not have permission to perform this action' });
    return;
  }
  next();
};
