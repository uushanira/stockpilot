import bcrypt from 'bcrypt';
import { UniqueConstraintError } from 'sequelize';
import { AdminBootstrapError, AdminBootstrapStore, bootstrapInitialAdmin } from '../src/services/admin-bootstrap';
import { assertLocalBootstrapEnvironment, parseAdminBootstrapInput } from '../src/validators/admin-bootstrap';
import { UserRole } from '../src/models/user-role';

const input = () => parseAdminBootstrapInput({
  BOOTSTRAP_ADMIN_NAME: '  Local Admin  ',
  BOOTSTRAP_ADMIN_EMAIL: '  ADMIN@Example.com ',
  BOOTSTRAP_ADMIN_PASSWORD: 'Correct-Horse-Battery-42',
});

describe('one-time local Admin bootstrap', () => {
  it('refuses to run outside development', () => {
    expect(() => assertLocalBootstrapEnvironment('production')).toThrow('NODE_ENV=development');
    expect(() => assertLocalBootstrapEnvironment('development')).not.toThrow();
  });

  it('requires all bootstrap credentials and normalizes the email', () => {
    expect(() => parseAdminBootstrapInput({})).toThrow('Set BOOTSTRAP_ADMIN_NAME');
    expect(input()).toMatchObject({ name: 'Local Admin', email: 'admin@example.com' });
  });

  it('hashes the password and creates an Admin without changing existing accounts', async () => {
    const created: Array<{ name: string; email: string; passwordHash: string; role: UserRole.Admin }> = [];
    const store: AdminBootstrapStore = {
      withExclusiveLock: async (action) => action(),
      countAdmins: async () => 0,
      createAdmin: async (values) => { created.push(values); },
    };

    await bootstrapInitialAdmin(input(), store);

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ name: 'Local Admin', email: 'admin@example.com', role: UserRole.Admin });
    expect(created[0].passwordHash).not.toBe('Correct-Horse-Battery-42');
    expect(await bcrypt.compare('Correct-Horse-Battery-42', created[0].passwordHash)).toBe(true);
  });

  it('refuses to create another Admin and does not call create', async () => {
    const createAdmin = jest.fn<Promise<void>, [ { name: string; email: string; passwordHash: string; role: UserRole.Admin } ]>();
    const store: AdminBootstrapStore = {
      withExclusiveLock: async (action) => action(),
      countAdmins: async () => 1,
      createAdmin,
    };

    await expect(bootstrapInitialAdmin(input(), store)).rejects.toBeInstanceOf(AdminBootstrapError);
    expect(createAdmin).not.toHaveBeenCalled();
  });

  it('serializes concurrent bootstrap attempts so only one initial Admin is created', async () => {
    let adminCount = 0;
    let lockTail = Promise.resolve();
    const created: string[] = [];
    const store: AdminBootstrapStore = {
      withExclusiveLock: async (action) => {
        const previous = lockTail;
        let unlock!: () => void;
        lockTail = new Promise<void>((resolve) => { unlock = resolve; });
        await previous;
        try {
          return await action();
        } finally {
          unlock();
        }
      },
      countAdmins: async () => adminCount,
      createAdmin: async ({ email }) => {
        created.push(email);
        adminCount += 1;
      },
    };

    const results = await Promise.allSettled([
      bootstrapInitialAdmin(input(), store),
      bootstrapInitialAdmin(input(), store),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(created).toEqual(['admin@example.com']);
  });

  it('does not alter a user when the email already exists', async () => {
    const store: AdminBootstrapStore = {
      withExclusiveLock: async (action) => action(),
      countAdmins: async () => 0,
      createAdmin: async () => {
        throw new UniqueConstraintError({ errors: [], fields: { email: 'admin@example.com' } });
      },
    };

    await expect(bootstrapInitialAdmin(input(), store)).rejects.toThrow('That email already belongs to an account');
  });
});
