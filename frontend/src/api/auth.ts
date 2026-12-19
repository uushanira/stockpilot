import { apiClient } from './client';
import type { ApiEnvelope, UserProfile } from '@/types/api';

export interface LoginInput { email: string; password: string }
export interface LoginResult { user: UserProfile; accessToken: string }

export async function loginRequest(input: LoginInput): Promise<LoginResult> {
  const { data } = await apiClient.post<ApiEnvelope<LoginResult>>('/auth/login', input);
  return data.data;
}

export async function getCurrentUser(): Promise<UserProfile> {
  const { data } = await apiClient.get<ApiEnvelope<{ user: UserProfile }>>('/users/me');
  return data.data.user;
}
