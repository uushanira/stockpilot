import { BarChart3, Boxes, FileBarChart2, MoveRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/common/badge';
import { Card } from '@/components/common/card';
import { PageHeader } from '@/components/layout/page-header';
import { useAuth } from '@/providers/auth-provider';
import { can } from '@/utils/permissions';

export function DashboardPage() {
  const { user } = useAuth();
  const cards = [
    { title: 'Inventory workspace', body: 'Review stock levels, movements and items at or below reorder point.', href: '/inventory', icon: Boxes },
    { title: 'Reports', body: 'Open operational and, where permitted, financial reports.', href: '/reports', icon: FileBarChart2 },
    { title: 'Analytics dashboard', body: 'Dashboard metrics and trend visualizations are planned for Phase 9.2.', href: '/reports', icon: BarChart3 },
  ];
  return <>
    <PageHeader title="Dashboard" description={`Welcome back, ${user?.name ?? 'StockPilot user'}. Your workspace is ready.`} action={<Badge tone="blue">Phase 9.1 foundation</Badge>} />
    <section aria-label="Workspace shortcuts" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {cards.filter((item) => item.href !== '/reports' || can(user?.role, 'operational')).map((item) => {
        const Icon = item.icon;
        return <Card key={item.title} className="p-5"><div className="mb-5 grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-700"><Icon className="size-5" /></div><h2 className="font-semibold text-slate-900">{item.title}</h2><p className="mt-1 min-h-12 text-sm leading-6 text-slate-500">{item.body}</p><Link to={item.href} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Open workspace <MoveRight className="size-4" /></Link></Card>;
      })}
    </section>
    <Card className="mt-6 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold text-slate-900">No dashboard metrics yet</h2><p className="mt-1 text-sm text-slate-500">This foundation does not display sample figures. Live analytics arrive in the next phase.</p></div><Badge tone="neutral">No sample data</Badge></Card>
  </>;
}
