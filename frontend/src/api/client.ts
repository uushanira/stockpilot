import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { normalizeApiError } from './errors';

const baseURL = import.meta.env.VITE_API_BASE_URL?.trim() || '/api/v1';

export const apiClient = axios.create({ baseURL, timeout: 15_000, headers: { Accept: 'application/json' } });

let accessToken: string | null = null;
let onSessionExpired: (() => void) | undefined;

export const setAccessToken = (token: string | null): void => { accessToken = token; };
export const setSessionExpiredHandler = (handler?: () => void): void => { onSessionExpired = handler; };

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const isLoginRequest = error.config?.url?.replace(/\/$/, '').endsWith('/auth/login');
    if (error.response?.status === 401 && !isLoginRequest) onSessionExpired?.();
    return Promise.reject(normalizeApiError(error));
  },
);
