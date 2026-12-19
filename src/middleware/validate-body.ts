import { RequestHandler } from 'express';
import { ZodType } from 'zod';

export const validateBody = (schema: ZodType): RequestHandler => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      status: 'error',
      message: 'Invalid request body',
      details: result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    });
    return;
  }
  req.body = result.data;
  next();
};
