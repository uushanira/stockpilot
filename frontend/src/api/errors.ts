import axios from 'axios';
import type { ApiFailure } from '@/types/api';

export type ApiErrorKind = 'http' | 'network' | 'validation' | 'unknown';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind,
    readonly status?: number,
    readonly details?: Array<{ path: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function normalizeApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (axios.isAxiosError<ApiFailure>(error)) {
    if (!error.response) {
      return new ApiError('Unable to reach StockPilot. Check your connection and try again.', 'network');
    }
    const { status, data } = error.response;
    const message = typeof data?.message === 'string' ? data.message : 'The request could not be completed.';
    const details = Array.isArray(data?.details) ? data.details : undefined;
    return new ApiError(message, status === 400 && details ? 'validation' : 'http', status, details);
  }
  return new ApiError('Something went wrong. Please try again.', 'unknown');
}
