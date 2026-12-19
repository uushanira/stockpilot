import { RequestHandler } from 'express';
import { ZodType } from 'zod';

export const validateQuery = (schema: ZodType): RequestHandler => (req, res, next) => {
  const result = schema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({
      status: 'error',
      message: 'Invalid query parameters',
      details: result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    });
    return;
  }
  res.locals.validatedQuery = result.data;
  next();
};
