import { RequestHandler } from 'express';
import { ZodType } from 'zod';
import { validateBody } from './validate-body';
import { UserRole } from '../models/user-role';

export const validateBusinessPartnerUpdate = (adminSchema: ZodType, managerSchema: ZodType): RequestHandler => (req, res, next) => {
  const schema = req.auth?.role === UserRole.Admin ? adminSchema : managerSchema;
  return validateBody(schema)(req, res, next);
};
