import { createContext, useCallback, useContext, useMemo, useState, type PropsWithChildren } from 'react';
import { CircleCheck, CircleX, X } from 'lucide-react';
import { Button } from '@/components/common/button';

type ToastTone = 'success' | 'error';
interface ToastMessage { id: number; message: string; tone: ToastTone }
interface ToastContextValue { showToast: (message: string, tone?: ToastTone) => void }
const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: PropsWithChildren) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const dismiss = useCallback((id: number) => setToasts((items) => items.filter((item) => item.id !== id)), []);
  const showToast = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items, { id, message, tone }]);
    window.setTimeout(() => dismiss(id), 4500);
  }, [dismiss]);
  const value = useMemo(() => ({ showToast }), [showToast]);
  return <ToastContext.Provider value={value}>{children}<div className="fixed right-4 top-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
    {toasts.map((toast) => <div key={toast.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
      {toast.tone === 'success' ? <CircleCheck className="size-5 text-emerald-600" aria-hidden="true" /> : <CircleX className="size-5 text-rose-600" aria-hidden="true" />}
      <span className="flex-1 text-sm text-slate-800">{toast.message}</span><Button variant="ghost" className="min-h-8 px-2" aria-label="Dismiss notification" onClick={() => dismiss(toast.id)}><X className="size-4" /></Button>
    </div>)}
  </div></ToastContext.Provider>;
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
}
