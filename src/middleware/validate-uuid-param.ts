import { RequestHandler } from 'express';
import { z } from 'zod';

export const validateUuidParam = (name: string): RequestHandler => (req, res, next) => {
  if (!z.string().uuid().safeParse(req.params[name]).success) {
    res.status(400).json({ status: 'error', message: `Invalid ${name}` });
    return;
  }
  next();
};
