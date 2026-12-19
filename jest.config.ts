import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.ts'],
  setupFiles: ['<rootDir>/tests/jest-safety.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup-after-env.ts'],
};

export default config;
