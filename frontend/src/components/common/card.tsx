import type { HTMLAttributes, PropsWithChildren } from 'react';

export function Card({ className = '', ...props }: PropsWithChildren<HTMLAttributes<HTMLElement>>) {
  return <section className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`} {...props} />;
}
