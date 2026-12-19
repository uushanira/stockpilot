import { ChevronRight, Home } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { pageTitles } from '@/routes/route-config';

export function Breadcrumbs() {
  const { pathname } = useLocation();
  const title = pageTitles[pathname];
  if (!title || pathname === '/') return null;
  return <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-2 text-xs text-slate-500">
    <Link to="/" className="rounded text-slate-500 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><Home className="size-4" aria-label="Dashboard" /></Link>
    <ChevronRight className="size-3" aria-hidden="true" /><span aria-current="page" className="font-medium text-slate-700">{title}</span>
  </nav>;
}
