import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/app-layout';
import { LoginPage } from '@/features/auth/login-page';
import { ProfilePage } from '@/features/auth/profile-page';
import { DashboardPage } from '@/features/dashboard/dashboard-page';
import { AccessDeniedPage, NotFoundPage, PlaceholderPage } from '@/features/placeholders/placeholder-page';
import { navigationGroups } from './route-config';
import { LoginRoute, PermissionRoute, ProtectedRoute } from './guards';

export function AppRoutes() {
  const items = navigationGroups.flatMap((group) => group.items);
  return <BrowserRouter><Routes>
    <Route element={<LoginRoute />}><Route path="/login" element={<LoginPage />} /></Route>
    <Route element={<ProtectedRoute />}><Route element={<AppLayout />}>
      <Route index element={<DashboardPage />} />
      {items.filter((item) => item.path !== '/').map((item) => <Route key={item.path} element={<PermissionRoute permission={item.permission} />}><Route path={item.path.slice(1)} element={<PlaceholderPage title={item.label} />} /></Route>)}
      <Route path="profile" element={<ProfilePage />} />
      <Route path="access-denied" element={<AccessDeniedPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Route></Route>
  </Routes></BrowserRouter>;
}
