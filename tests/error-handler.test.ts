import type { Request, Response } from 'express';
import { DatabaseError } from 'sequelize';
import { errorHandler } from '../src/middleware/error-handler';

describe('error handler database error responses', () => {
  afterEach(() => jest.restoreAllMocks());

  it('does not expose SQL or database details to API clients or logs', () => {
    const databaseError = new DatabaseError(Object.assign(
      new Error("Column 'reorder_level' in where clause is ambiguous"),
      { sql: 'SELECT * FROM inventory JOIN products', code: 'ER_BAD_FIELD_ERROR' },
    ));
    const json = jest.fn();
    const status = jest.fn().mockReturnThis();
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    errorHandler(databaseError, {} as Request, { status, json } as unknown as Response, jest.fn());

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({ status: 'error', message: 'Internal server error' });
    expect(JSON.stringify(json.mock.calls)).not.toContain('reorder_level');
    expect(JSON.stringify(log.mock.calls)).not.toContain('SELECT *');
    expect(log).toHaveBeenCalledWith({ type: 'database_error', name: 'SequelizeDatabaseError', message: 'Database operation failed' });
  });
});
