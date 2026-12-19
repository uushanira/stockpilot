import { AlertTriangle, Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './button';

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
    <Inbox className="mx-auto mb-3 size-8 text-slate-400" aria-hidden="true" />
    <h2 className="font-semibold text-slate-800">{title}</h2><p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
    <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" /><div><p className="font-semibold">We couldn’t load this view</p><p className="mt-1 text-sm">{message}</p>
      {onRetry && <Button variant="secondary" className="mt-3 min-h-9" onClick={onRetry}>Try again</Button>}</div>
  </div>;
}
