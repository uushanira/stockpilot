import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from '@/providers/auth-provider';
import { QueryProvider } from '@/providers/query-provider';
import { ToastProvider } from '@/providers/toast-provider';
import { AppRoutes } from '@/routes/app-routes';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryProvider><AuthProvider><ToastProvider><AppRoutes /></ToastProvider></AuthProvider></QueryProvider></StrictMode>,
);
