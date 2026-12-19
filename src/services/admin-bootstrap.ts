import bcrypt from 'bcrypt';
import { UniqueConstraintError } from 'sequelize';
import { sequelize } from '../config/database';
import { User, UserRole } from '../models/user';
import { AdminBootstrapInput } from '../validators/admin-bootstrap';

const LOCK_NAME = 'stockpilot:admin-bootstrap:v1';
const SALT_ROUNDS = 12;

export class AdminBootstrapError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdminBootstrapError';
  }
}

export interface AdminBootstrapStore {
  withExclusiveLock<T>(action: () => Promise<T>): Promise<T>;
  countAdmins(): Promise<number>;
  createAdmin(values: { name: string; email: string; passwordHash: string; role: UserRole.Admin }): Promise<void>;
}

interface MysqlPromiseConnection {
  promise(): {
    query(sql: string, values?: unknown[]): Promise<unknown>;
  };
}

const withMysqlAdvisoryLock = async <T>(action: () => Promise<T>): Promise<T> => {
  const connection = await sequelize.connectionManager.getConnection({ type: 'write', useMaster: true });
  const mysql = connection as MysqlPromiseConnection;
  let acquired = false;

  try {
    const [lockRows] = await mysql.promise().query('SELECT GET_LOCK(?, 0) AS acquired', [LOCK_NAME]) as [
      Array<{ acquired: number | null }>,
      unknown,
    ];
    acquired = lockRows[0]?.acquired === 1;
    if (!acquired) {
      throw new AdminBootstrapError('Another Admin bootstrap is running. Try again after it finishes.');
    }

    return await action();
  } finally {
    if (acquired) {
      try {
        const [releaseRows] = await mysql.promise().query('SELECT RELEASE_LOCK(?) AS released', [LOCK_NAME]) as [
          Array<{ released: number | null }>,
          unknown,
        ];
        if (releaseRows[0]?.released !== 1) {
          throw new Error('MySQL did not release the Admin bootstrap lock');
        }
        sequelize.connectionManager.releaseConnection(connection);
      } catch (error) {
        await sequelize.connectionManager.destroyConnection(connection);
        throw error;
      }
    } else {
      sequelize.connectionManager.releaseConnection(connection);
    }
  }
};

const productionStore: AdminBootstrapStore = {
  withExclusiveLock: withMysqlAdvisoryLock,
  countAdmins: () => User.count({ where: { role: UserRole.Admin } }),
  createAdmin: async (values) => {
    await User.create(values);
  },
};

export const bootstrapInitialAdmin = async (
  input: AdminBootstrapInput,
  store: AdminBootstrapStore = productionStore,
): Promise<void> => store.withExclusiveLock(async () => {
  if ((await store.countAdmins()) > 0) {
    throw new AdminBootstrapError('An Admin account already exists. No user records were changed.');
  }

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  try {
    await store.createAdmin({ name: input.name, email: input.email, passwordHash, role: UserRole.Admin });
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw new AdminBootstrapError('That email already belongs to an account. No user records were changed.');
    }
    throw error;
  }
});
