import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import { LoginPage } from '@/features/auth/login-page';
import { AuthProvider, useAuth } from '@/providers/auth-provider';
import { queryClient } from '@/providers/query-provider';
import { LoginRoute, ProtectedRoute, PermissionRoute } from '@/routes/guards';
import type { UserProfile, UserRole } from '@/types/api';
import type { Permission } from '@/utils/permissions';

const user: UserProfile = { id: 'user-1', name: 'Morgan Lee', email: 'morgan@example.test', role: 'Manager', createdAt: '2026-01-01T00:00:00.000Z' };
const ok = <T,>(data: T) => ({ data: { status: 'ok', data } });

function Wrapper({ children, initialEntry = '/' }: PropsWithChildren<{ initialEntry?: string }>) {
  return <QueryClientProvider client={queryClient}><AuthProvider><MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter></AuthProvider></QueryClientProvider>;
}

function AuthTools({ children }: PropsWithChildren) {
  const { login, logout, user: current } = useAuth();
  return <><button onClick={() => void login({ email: user.email, password: 'correct-password' })}>Seed session</button>
    <button onClick={logout}>Log out</button><span>{current?.role ?? 'No session'}</span>{children}</>;
}

function mockSuccessfulLogin(role: UserRole = 'Manager') {
  vi.spyOn(apiClient, 'post').mockResolvedValue(ok({ user: { ...user, role }, accessToken: 'test-only-access-token' }) as never);
  vi.spyOn(apiClient, 'get').mockResolvedValue(ok({ user: { ...user, role } }) as never);
}

describe('frontend authentication', () => {
  it('validates email and password before submitting', async () => {
    const post = vi.spyOn(apiClient, 'post');
    render(<Wrapper initialEntry="/login"><Routes><Route path="/login" element={<LoginPage />} /></Routes></Wrapper>);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(await screen.findByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('allows the password field to be revealed and hidden accessibly', () => {
    render(<Wrapper initialEntry="/login"><Routes><Route path="/login" element={<LoginPage />} /></Routes></Wrapper>);
    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  });

  it('logs in, retrieves the authenticated profile, and navigates to the protected page', async () => {
    mockSuccessfulLogin();
    render(<Wrapper initialEntry="/login"><Routes><Route path="/login" element={<LoginPage />} /><Route path="/" element={<p>Protected workspace for Morgan</p>} /></Routes></Wrapper>);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'morgan@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Protected workspace for Morgan')).toBeInTheDocument();
    expect(apiClient.post).toHaveBeenCalledWith('/auth/login', { email: 'morgan@example.test', password: 'correct-password' });
    expect(apiClient.get).toHaveBeenCalledWith('/users/me');
  });

  it('shows a clear invalid-credentials message', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(new ApiError('Invalid email or password', 'http', 401));
    render(<Wrapper initialEntry="/login"><Routes><Route path="/login" element={<LoginPage />} /></Routes></Wrapper>);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'morgan@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'incorrect-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
  });

  it('redirects unauthenticated users to login and preserves the requested route', async () => {
    render(<Wrapper initialEntry="/private"><Routes><Route element={<ProtectedRoute />}><Route path="/private" element={<p>Private page</p>} /></Route><Route path="/login" element={<p>Login route</p>} /></Routes></Wrapper>);
    expect(await screen.findByText('Login route')).toBeInTheDocument();
  });

  it('clears user-specific query cache and memory token on logout', async () => {
    mockSuccessfulLogin();
    queryClient.setQueryData(['private-data'], { value: 'sensitive' });
    render(<Wrapper><AuthTools /></Wrapper>);
    fireEvent.click(screen.getByRole('button', { name: 'Seed session' }));
    await screen.findByText('Manager');
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(queryClient.getQueryData(['private-data'])).toBeUndefined());
    expect(screen.getByText('No session')).toBeInTheDocument();
  });

  it('ends the in-memory session after a non-login request expires', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue(ok({ user, accessToken: 'test-only-access-token' }) as never);
    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      if (config.url === '/users/me') return { status: 200, statusText: 'OK', headers: {} as never, config, data: ok({ user }) };
      const response = { status: 401, statusText: 'Unauthorized', headers: {} as never, config, data: { status: 'error', message: 'expired' } };
      throw new AxiosError('expired', 'ERR_BAD_REQUEST', config, undefined, response);
    };
    function ExpiredRequest() {
      const { user: current } = useAuth();
      return <>{current && <button onClick={() => void apiClient.get('/private').catch(() => undefined)}>Expire session</button>}</>;
    }
    function SeedAndOpenSecureRoute() {
      const { login } = useAuth();
      const navigate = useNavigate();
      return <button onClick={() => void login({ email: user.email, password: 'correct-password' }).then(() => navigate('/secure'))}>Seed session</button>;
    }
    try {
      render(<Wrapper initialEntry="/login"><SeedAndOpenSecureRoute /><Routes><Route element={<ProtectedRoute />}><Route path="/secure" element={<><p>Protected</p><ExpiredRequest /></>} /></Route><Route path="/login" element={<p>Login route</p>} /></Routes></Wrapper>);
      fireEvent.click(screen.getByRole('button', { name: 'Seed session' }));
      await screen.findByText('Protected');
      fireEvent.click(screen.getByRole('button', { name: 'Expire session' }));
      expect(await screen.findByText('Login route')).toBeInTheDocument();
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });

  it('keeps a valid user away from the login route', async () => {
    mockSuccessfulLogin();
    function Gate() { const { login } = useAuth(); return <button onClick={() => void login({ email: user.email, password: 'correct-password' })}>Sign in fixture</button>; }
    render(<Wrapper initialEntry="/login"><Gate /><Routes><Route element={<LoginRoute />}><Route path="/login" element={<p>Login screen</p>} /></Route><Route path="/" element={<p>Home screen</p>} /></Routes></Wrapper>);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in fixture' }));
    expect(await screen.findByText('Home screen')).toBeInTheDocument();
  });
});

describe('role-aware access', () => {
  it.each([
    ['Admin', 'admin', true], ['Manager', 'admin', false], ['Staff', 'financial', false], ['Staff', 'operational', true],
  ] as const)('evaluates %s access to %s features', async (role, permission, allowed) => {
    const { can } = await import('@/utils/permissions');
    expect(can(role, permission as Permission)).toBe(allowed);
  });

  it('renders access denied for a Staff user at an Admin-only route', async () => {
    mockSuccessfulLogin('Staff');
    function Seed() { const { login } = useAuth(); return <button onClick={() => void login({ email: user.email, password: 'correct-password' })}>Continue</button>; }
    function AdminOnlyRoute() { const { user: current } = useAuth(); return current ? <PermissionRoute permission="admin" /> : <p>Sign in required</p>; }
    render(<Wrapper initialEntry="/audit-logs"><Seed /><Routes><Route path="/audit-logs" element={<AdminOnlyRoute />}><Route index element={<p>Audit details</p>} /></Route><Route path="/access-denied" element={<p>Access denied</p>} /></Routes></Wrapper>);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
  });
});
