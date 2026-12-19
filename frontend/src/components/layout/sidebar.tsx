import { Boxes, ChevronsLeft, ChevronsRight, X } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '@/providers/auth-provider';
import { can } from '@/utils/permissions';
import { navigationGroups } from '@/routes/route-config';

interface SidebarProps { collapsed: boolean; mobileOpen: boolean; onToggleCollapse: () => void; onCloseMobile: () => void }

export function Sidebar({ collapsed, mobileOpen, onToggleCollapse, onCloseMobile }: SidebarProps) {
  const { user } = useAuth();
  return <>
    {mobileOpen && <button className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" aria-label="Close navigation" onClick={onCloseMobile} />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-slate-950 text-slate-200 transition-[transform,width] duration-200 lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} ${collapsed ? 'lg:w-[5.5rem]' : 'lg:w-64'}`}>
      <div className={`flex h-16 shrink-0 items-center border-b border-white/10 px-5 ${collapsed ? 'lg:justify-center lg:px-3' : 'justify-between'}`}>
        <div className="flex items-center gap-3 overflow-hidden"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-500 text-white"><Boxes className="size-5" /></span>
          <span className={`${collapsed ? 'lg:hidden' : ''}`}><span className="block text-base font-bold tracking-tight text-white">StockPilot</span><span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">Operations</span></span>
        </div>
        <button className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden" aria-label="Close navigation" onClick={onCloseMobile}><X className="size-5" /></button>
      </div>
      <nav aria-label="Main navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {navigationGroups.map((group) => {
          const items = group.items.filter((item) => can(user?.role, item.permission));
          if (!items.length) return null;
          return <section key={group.label} aria-label={group.label}>
            <h2 className={`mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500 ${collapsed ? 'lg:sr-only' : ''}`}>{group.label}</h2>
            <div className="space-y-1">{items.map((item) => {
              const Icon = item.icon;
              return <NavLink key={item.path} to={item.path} end={item.path === '/'} onClick={onCloseMobile}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) => `group flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${collapsed ? 'lg:justify-center lg:px-0' : ''} ${isActive ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-300 hover:bg-white/8 hover:text-white'}`}>
                <Icon className="size-[18px] shrink-0" aria-hidden="true" /><span className={collapsed ? 'lg:hidden' : ''}>{item.label}</span>
              </NavLink>;
            })}</div>
          </section>;
        })}
      </nav>
      <button onClick={onToggleCollapse} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="hidden h-12 shrink-0 items-center justify-center gap-2 border-t border-white/10 text-sm text-slate-400 hover:bg-white/5 hover:text-white lg:flex">
        {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" />Collapse menu</>}
      </button>
    </aside>
  </>;
}
