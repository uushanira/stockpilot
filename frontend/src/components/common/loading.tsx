import { LoaderCircle } from 'lucide-react';

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span className="inline-flex items-center gap-2 text-sm text-slate-500" role="status"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />{label}</span>;
}

export function LoadingScreen({ label = 'Loading StockPilot' }: { label?: string }) {
  return <main className="grid min-h-screen place-items-center bg-slate-50"><Spinner label={label} /></main>;
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200 ${className}`} aria-hidden="true" />;
}
