import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/providers/auth-provider';
import { can, type Permission } from '@/utils/permissions';
import { LoadingScreen } from '@/components/common/loading';

export function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <LoadingScreen label="Checking your session" />;
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

export function PermissionRoute({ permission }: { permission: Permission }) {
  const { user } = useAuth();
  return can(user?.role, permission) ? <Outlet /> : <Navigate to="/access-denied" replace />;
}

export function LoginRoute() {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Navigate to="/" replace /> : <Outlet />;
}
