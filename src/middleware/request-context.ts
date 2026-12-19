import { randomUUID } from 'node:crypto';
import { RequestHandler } from 'express';
import { runWithRequestContext } from '../services/request-context';
export const requestContext: RequestHandler = (req, res, next) => {
  const supplied = req.header('x-request-id');
  const requestId = supplied && /^[A-Za-z0-9._:-]{1,128}$/.test(supplied) ? supplied : randomUUID();
  res.setHeader('X-Request-Id', requestId);
  runWithRequestContext(requestId, next);
};
