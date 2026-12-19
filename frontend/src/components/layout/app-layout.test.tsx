import { render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '@/providers/auth-provider';
import { queryClient } from '@/providers/query-provider';
import { AppLayout } from './app-layout';

describe('application layout', () => {
  it('renders the responsive navigation shell, header, and page content', () => {
    render(<QueryClientProvider client={queryClient}><AuthProvider><MemoryRouter><Routes><Route element={<AppLayout />}><Route index element={<p>Workspace content</p>} /></Route></Routes></MemoryRouter></AuthProvider></QueryClientProvider>);
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open navigation' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Workspace content')).toBeInTheDocument();
  });
});
