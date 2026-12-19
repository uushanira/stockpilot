import type { ErrorRequestHandler } from 'express';
import { BaseError } from 'sequelize';
import { env } from '../config/env';

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const statusCode = Number(error?.statusCode ?? error?.status ?? 500);
  const safeStatusCode = statusCode >= 400 && statusCode < 600 ? statusCode : 500;
  const databaseError = error instanceof BaseError;
  const message = (databaseError || (safeStatusCode === 500 && env.NODE_ENV === 'production'))
    ? 'Internal server error'
    : (error?.message ?? 'Internal server error');

  if (safeStatusCode >= 500) {
    if (databaseError) {
      console.error({ type: 'database_error', name: error.name, message: 'Database operation failed' });
    } else {
      console.error(error);
    }
  }

  res.status(safeStatusCode).json({
    status: 'error',
    message,
  });
};
