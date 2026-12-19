import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  API_PREFIX: z.string().default('/api/v1'),
  DB_HOST: z.string().default('localhost'),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_NAME: z.string().default('stockpilot'),
  DB_USER: z.string().default('root'),
  DB_PASSWORD: z.string().default(''),
  DB_LOGGING: z.enum(['true', 'false']).default('false'),
  JWT_SECRET: z.string().refine((secret) => Buffer.byteLength(secret, 'utf8') >= 32, 'JWT_SECRET must be at least 32 bytes'),
  JWT_EXPIRES_IN: z.string().regex(/^\d+(s|m|h|d)$/).default('1d'),
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
  REDIS_DB: z.coerce.number().int().min(0).default(0),
  QUEUE_PREFIX: z.string().default('stockpilot-dev'),
  QUEUE_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default(''),
  SMTP_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  EMAIL_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  NOTIFICATION_TIMEZONE: z.string().min(1).refine((timezone) => {
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }); return true; } catch { return false; }
  }, 'NOTIFICATION_TIMEZONE must be a valid IANA timezone').default('UTC'),
  OVERDUE_REMINDER_INTERVAL_DAYS: z.coerce.number().int().positive().default(7),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().max(100).default(5),
  CSV_EXPORT_MAX_ROWS: z.coerce.number().int().positive().max(10000).default(1000),
}).refine((value) => !value.EMAIL_ENABLED || Boolean(value.SMTP_HOST && value.SMTP_FROM), {
  message: 'SMTP_HOST and SMTP_FROM are required when EMAIL_ENABLED=true', path: ['EMAIL_ENABLED'],
}).refine((value) => Boolean(value.SMTP_USER) === Boolean(value.SMTP_PASSWORD), {
  message: 'SMTP_USER and SMTP_PASSWORD must be configured together', path: ['SMTP_USER'],
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
}

export const env = parsed.data;
