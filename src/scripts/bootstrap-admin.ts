import { sequelize } from '../config/database';
import { env } from '../config/env';
import { AdminBootstrapError, bootstrapInitialAdmin } from '../services/admin-bootstrap';
import {
  AdminBootstrapConfigurationError,
  assertLocalBootstrapEnvironment,
  parseAdminBootstrapInput,
} from '../validators/admin-bootstrap';

const run = async (): Promise<void> => {
  assertLocalBootstrapEnvironment(env.NODE_ENV);
  // Bootstrap credentials and SQL bind values must never be written to development logs.
  (sequelize as unknown as { options: { logging: boolean } }).options.logging = false;
  const input = parseAdminBootstrapInput(process.env);
  await sequelize.authenticate();
  await bootstrapInitialAdmin(input);
  console.log('Initial Admin account created.');
};

void run()
  .catch((error: unknown) => {
    const message = error instanceof AdminBootstrapError || error instanceof AdminBootstrapConfigurationError
      ? error.message
      : error instanceof Error
        ? error.name
        : 'Unknown error';
    console.error(`Admin bootstrap failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
