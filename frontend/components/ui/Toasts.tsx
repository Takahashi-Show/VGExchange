'use client';

import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToastStore } from '@/lib/store/toast';

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertTriangle,
};
const COLORS = {
  success: 'text-up',
  error: 'text-down',
  info: 'text-info',
  warning: 'text-accent',
};

export default function Toasts() {
  const toasts = useToastStore((s) => s.toasts);
  const remove = useToastStore((s) => s.remove);
  return (
    <div className="fixed top-[72px] right-4 z-[200] flex flex-col gap-2.5 w-[340px] max-w-[calc(100vw-32px)] pointer-events-none">
      {toasts.map((t) => {
        const Icon = ICONS[t.type];
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-lg border border-line2 bg-panel px-3.5 py-3 animate-slideIn"
            style={{ boxShadow: 'var(--shadow)' }}
          >
            <Icon size={18} className={`${COLORS[t.type]} shrink-0 mt-0.5`} />
            <div className="flex-1 min-w-0">
              <div className="text-base font-medium text-ink">{t.title}</div>
              {t.message && <div className="text-sm text-muted mt-0.5 break-words leading-relaxed">{t.message}</div>}
            </div>
            <button onClick={() => remove(t.id)} className="text-muted hover:text-ink shrink-0 p-0.5">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
