import { Card } from '@/components/common/card';
import { PageHeader } from '@/components/layout/page-header';
import { useAuth } from '@/providers/auth-provider';
import { roleLabel } from '@/utils/permissions';

export function ProfilePage() {
  const { user } = useAuth();
  return <><PageHeader title="Your profile" description="Profile information supplied by the StockPilot API." />
    <Card className="max-w-2xl divide-y divide-slate-100">
      {[['Name', user?.name], ['Email', user?.email], ['Role', user?.role ? roleLabel[user.role] : ''], ['Account ID', user?.id]].map(([label, value]) => <div key={label} className="grid gap-1 px-5 py-4 sm:grid-cols-[10rem_1fr]"><span className="text-sm text-slate-500">{label}</span><span className="break-all text-sm font-medium text-slate-800">{value}</span></div>)}
    </Card>
  </>;
}
