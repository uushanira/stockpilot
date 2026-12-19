import { ArrowUpRight, CircleHelp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/common/badge';
import { Card } from '@/components/common/card';
import { PageHeader } from '@/components/layout/page-header';

export function PlaceholderPage({ title, kind = 'module' }: { title: string; kind?: 'module' | 'dashboard' }) {
  return <>
    <PageHeader title={title} description={kind === 'dashboard' ? 'The analytics experience is planned for Phase 9.2.' : `The ${title.toLowerCase()} workspace will be delivered in a later frontend phase.`} action={<Badge tone="amber">Coming in a later phase</Badge>} />
    <Card className="max-w-3xl p-6 sm:p-8"><div className="flex gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700"><CircleHelp className="size-5" /></span><div><h2 className="font-semibold text-slate-900">Frontend workspace not implemented</h2><p className="mt-2 text-sm leading-6 text-slate-600">This route is reserved for StockPilot’s next module phase. It does not display fabricated records or submit business changes.</p><div className="mt-5 flex flex-wrap gap-3"><Link to="/" className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2">Back to overview <ArrowUpRight className="size-4" /></Link></div></div></div></Card>
  </>;
}

export function AccessDeniedPage() {
  return <><PageHeader title="Access denied" description="Your account does not have permission to open this page." /><Card className="p-6"><p className="text-sm text-slate-600">StockPilot enforces access on the API as well as in navigation. If you need access, contact an administrator.</p></Card></>;
}

export function NotFoundPage() {
  return <><PageHeader title="Page not found" description="This address does not match a StockPilot page." /><Card className="p-6"><Link to="/" className="text-sm font-semibold text-blue-700 hover:underline">Return to dashboard</Link></Card></>;
}
