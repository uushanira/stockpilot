import { z } from 'zod';

export const adminBootstrapSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(12).max(72).refine(
    (password) => Buffer.byteLength(password, 'utf8') <= 72,
    'Password must be at most 72 bytes',
  ),
}).strict();

export type AdminBootstrapInput = z.infer<typeof adminBootstrapSchema>;

export class AdminBootstrapConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdminBootstrapConfigurationError';
  }
}

export const assertLocalBootstrapEnvironment = (nodeEnv: string): void => {
  if (nodeEnv !== 'development') {
    throw new AdminBootstrapConfigurationError('Admin bootstrap is available only when NODE_ENV=development.');
  }
};

export const parseAdminBootstrapInput = (env: NodeJS.ProcessEnv): AdminBootstrapInput => {
  const result = adminBootstrapSchema.safeParse({
    name: env.BOOTSTRAP_ADMIN_NAME,
    email: env.BOOTSTRAP_ADMIN_EMAIL,
    password: env.BOOTSTRAP_ADMIN_PASSWORD,
  });
  if (!result.success) {
    throw new AdminBootstrapConfigurationError('Set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, and a password of 12–72 bytes in BOOTSTRAP_ADMIN_PASSWORD.');
  }
  return result.data;
};
