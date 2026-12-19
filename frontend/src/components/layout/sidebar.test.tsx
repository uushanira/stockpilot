import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/api/client';
import { AuthProvider, useAuth } from '@/providers/auth-provider';
import { queryClient } from '@/providers/query-provider';
import { Sidebar } from './sidebar';
import type { UserRole } from '@/types/api';

const profile = { id: 'u1', name: 'Casey User', email: 'casey@example.test', role: 'Staff' as UserRole, createdAt: '2026-01-01' };
function Fixture() {
  const { login } = useAuth();
  return <><button onClick={() => void login({ email: profile.email, password: 'correct-password' })}>Load sidebar</button><Sidebar collapsed={false} mobileOpen={false} onToggleCollapse={vi.fn()} onCloseMobile={vi.fn()} /></>;
}

describe('role-based sidebar navigation', () => {
  it('shows operational links to Staff while hiding audit and user administration', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { status: 'ok', data: { user: profile, accessToken: 'test-token' } } } as never);
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { status: 'ok', data: { user: profile } } } as never);
    render(<QueryClientProvider client={queryClient}><AuthProvider><MemoryRouter><Fixture /></MemoryRouter></AuthProvider></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Load sidebar' }));
    expect(await screen.findByRole('link', { name: 'Inventory' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Audit logs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'User directory' })).not.toBeInTheDocument();
  });

  it('shows administrative monitoring links to Admin', async () => {
    const admin = { ...profile, role: 'Admin' as const };
    vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { status: 'ok', data: { user: admin, accessToken: 'test-token' } } } as never);
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { status: 'ok', data: { user: admin } } } as never);
    render(<QueryClientProvider client={queryClient}><AuthProvider><MemoryRouter><Fixture /></MemoryRouter></AuthProvider></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Load sidebar' }));
    expect(await screen.findByRole('link', { name: 'Audit logs' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'User directory' })).toBeInTheDocument();
  });
});
