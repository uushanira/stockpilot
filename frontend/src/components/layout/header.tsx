import { Bell, ChevronDown, LogOut, Menu, UserRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/providers/auth-provider';
import { pageTitles } from '@/routes/route-config';
import { roleLabel } from '@/utils/permissions';
import { Button } from '@/components/common/button';

export function Header({ onOpenMobile }: { onOpenMobile: () => void }) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const title = pageTitles[pathname] ?? (pathname === '/access-denied' ? 'Access denied' : 'StockPilot');
  const initials = user?.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'SP';
  return <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
    <div className="flex min-w-0 items-center gap-3">
      <Button variant="ghost" className="size-10 min-h-10 px-0 lg:hidden" aria-label="Open navigation" onClick={onOpenMobile}><Menu className="size-5" /></Button>
      <div className="min-w-0"><p className="truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">StockPilot</p><h1 className="truncate text-base font-bold text-slate-900">{title}</h1></div>
    </div>
    <div className="flex items-center gap-2 sm:gap-4">
      <Link to="/notifications" aria-label="Notifications" className="relative grid size-10 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><Bell className="size-5" /></Link>
      <details className="group relative">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg p-1.5 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:gap-3 sm:pl-2">
          <span className="grid size-9 place-items-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">{initials}</span>
          <span className="hidden text-left sm:block"><span className="block max-w-36 truncate text-sm font-semibold text-slate-800">{user?.name}</span><span className="block text-xs text-slate-500">{user?.role && roleLabel[user.role]}</span></span>
          <ChevronDown className="hidden size-4 text-slate-400 sm:block" />
        </summary>
        <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="border-b border-slate-100 px-3 py-2"><p className="truncate text-sm font-semibold text-slate-800">{user?.name}</p><p className="truncate text-xs text-slate-500">{user?.email}</p></div>
          <div className="mt-1"><Link to="/profile" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"><UserRound className="size-4" />Profile</Link>
            <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50"><LogOut className="size-4" />Sign out</button></div>
        </div>
      </details>
    </div>
  </header>;
}
