import { forwardRef, type InputHTMLAttributes } from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> { label: string; error?: string; hint?: string }
export const FormField = forwardRef<HTMLInputElement, Props>(function FormField({ label, error, hint, id, className = '', ...props }, ref) {
  const inputId = id ?? props.name;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  return <div className="space-y-1.5"><label htmlFor={inputId} className="block text-sm font-semibold text-slate-700">{label}</label>
    <input ref={ref} id={inputId} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : hint ? hintId : undefined}
      className={`block min-h-11 w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:ring-4 ${error ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-100' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'} ${className}`} {...props} />
    {hint && !error && <p id={hintId} className="text-xs text-slate-500">{hint}</p>}{error && <p id={errorId} role="alert" className="text-xs font-medium text-rose-600">{error}</p>}
  </div>;
});
