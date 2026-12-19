import { RequestHandler } from 'express';
import { idempotencyKeySchema } from '../validators/purchase-orders';

export const validateIdempotencyKey: RequestHandler = (req, res, next) => {
  const result = idempotencyKeySchema.safeParse(req.header('Idempotency-Key'));
  if (!result.success) {
    res.status(400).json({
      status: 'error',
      message: 'A valid Idempotency-Key header is required',
      details: result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    });
    return;
  }
  res.locals.idempotencyKey = result.data;
  next();
};
