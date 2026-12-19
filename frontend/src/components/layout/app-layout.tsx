import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Breadcrumbs } from './breadcrumbs';
import { Header } from './header';
import { Sidebar } from './sidebar';

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  return <div className="min-h-screen bg-slate-50">
    <Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onToggleCollapse={() => setCollapsed((value) => !value)} onCloseMobile={() => setMobileOpen(false)} />
    <div className={`min-h-screen transition-[padding] duration-200 ${collapsed ? 'lg:pl-[5.5rem]' : 'lg:pl-64'}`}>
      <Header onOpenMobile={() => setMobileOpen(true)} />
      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Breadcrumbs /><Outlet />
      </main>
    </div>
  </div>;
}
