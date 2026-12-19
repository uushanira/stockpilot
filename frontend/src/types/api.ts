export type UserRole = 'Admin' | 'Manager' | 'Staff';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface ApiEnvelope<T> {
  status: 'ok';
  data: T;
}

export interface ApiFailure {
  status: 'error';
  message: string;
  details?: Array<{ path: string; message: string }>;
}
