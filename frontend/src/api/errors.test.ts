import { AxiosError } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { apiClient, setSessionExpiredHandler } from './client';
import { normalizeApiError } from './errors';

describe('API error normalization', () => {
  it('normalizes validation details from the backend contract', () => {
    const error = new AxiosError('bad request', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 400, statusText: 'Bad Request', headers: {} as never, config: {} as never,
      data: { status: 'error', message: 'Invalid request body', details: [{ path: 'email', message: 'Invalid email' }] },
    });
    expect(normalizeApiError(error)).toMatchObject({ kind: 'validation', status: 400, message: 'Invalid request body', details: [{ path: 'email', message: 'Invalid email' }] });
  });

  it('normalizes unreachable API errors without leaking request details', () => {
    const error = new AxiosError('network down', 'ERR_NETWORK');
    expect(normalizeApiError(error)).toMatchObject({ kind: 'network', message: 'Unable to reach StockPilot. Check your connection and try again.' });
  });

  it('does not treat a 403 response as session expiry', async () => {
    const expired = vi.fn();
    setSessionExpiredHandler(expired);
    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      throw new AxiosError('forbidden', 'ERR_BAD_REQUEST', config, undefined, {
        status: 403, statusText: 'Forbidden', headers: {} as never, config, data: { status: 'error', message: 'Forbidden' },
      });
    };
    try {
      await expect(apiClient.get('/restricted')).rejects.toMatchObject({ status: 403, kind: 'http' });
      expect(expired).not.toHaveBeenCalled();
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });
});
