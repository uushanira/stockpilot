import { useEffect, useId, useRef } from 'react';
import { Button } from './button';

export function ConfirmationDialog({ open, title, description, confirmLabel = 'Confirm', onCancel, onConfirm }: {
  open: boolean; title: string; description: string; confirmLabel?: string; onCancel: () => void; onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} aria-labelledby={titleId} className="w-[min(92vw,28rem)] rounded-2xl p-0 shadow-2xl backdrop:bg-slate-950/40" onCancel={(event) => { event.preventDefault(); onCancel(); }}>
    <div className="p-6"><h2 id={titleId} className="text-lg font-bold text-slate-900">{title}</h2><p className="mt-2 text-sm text-slate-600">{description}</p>
      <div className="mt-6 flex justify-end gap-3"><Button variant="secondary" onClick={onCancel}>Cancel</Button><Button variant="danger" onClick={onConfirm}>{confirmLabel}</Button></div>
    </div>
  </dialog>;
}
