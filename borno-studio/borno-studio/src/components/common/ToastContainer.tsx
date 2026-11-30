import React from 'react';
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';
import { useUIStore } from '@/stores/useUIStore';

export const ToastContainer: React.FC = () => {
  const toasts = useUIStore((s) => s.toasts);
  const removeToast = useUIStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-20 right-4 z-50 flex flex-col gap-2 md:bottom-6"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'warning'
              ? AlertTriangle
              : toast.type === 'error'
                ? XCircle
                : Info;

        const colorClass =
          toast.type === 'success'
            ? 'border-emerald-500/40 text-emerald-400'
            : toast.type === 'warning'
              ? 'border-amber-500/40 text-amber-400'
              : toast.type === 'error'
                ? 'border-red-500/40 text-red-400'
                : 'border-indigo-500/40 text-indigo-400';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-xl border bg-[var(--studio-panel)] px-3.5 py-2.5 text-sm shadow-lg ${colorClass}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1 text-[var(--studio-text)]">{toast.message}</span>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              className="rounded p-0.5 text-[var(--studio-muted)] hover:text-[var(--studio-text)]"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
