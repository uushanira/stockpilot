import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { queryClient } from '@/providers/query-provider';
import { setAccessToken, setSessionExpiredHandler } from '@/api/client';

afterEach(() => {
  cleanup();
  queryClient.clear();
  setAccessToken(null);
  setSessionExpiredHandler(undefined);
  vi.restoreAllMocks();
});
