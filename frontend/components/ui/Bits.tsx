'use client';

import clsx from 'clsx';
import type { ReactNode } from 'react';

export function Toggle({
  checked,
  onChange,
  disabled = false,
  size = 'md',
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  const w = size === 'sm' ? 32 : 40;
  const h = size === 'sm' ? 18 : 22;
  const knob = size === 'sm' ? 14 : 18;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx('relative rounded-full transition-colors duration-200 shrink-0 disabled:opacity-40', checked ? 'bg-accent' : 'bg-[var(--line2)]')}
      style={{ width: w, height: h }}
    >
      <span
        className="absolute top-1/2 -translate-y-1/2 rounded-full bg-white shadow transition-all duration-200"
        style={{ width: knob, height: knob, left: checked ? w - knob - 2 : 2 }}
      />
    </button>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('flex flex-col items-center justify-center py-12 px-4 text-center', className)}>
      {icon && <div className="text-muted2 mb-3 opacity-70">{icon}</div>}
      <div className="text-md text-ink font-medium">{title}</div>
      {description && <div className="text-sm text-muted mt-1.5 max-w-sm leading-relaxed">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('skeleton', className)} />;
}

export function TableSkeleton({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="p-3 space-y-2.5">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className="h-4" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function Badge({
  children,
  color = 'muted',
  className,
}: {
  children: ReactNode;
  color?: 'muted' | 'up' | 'down' | 'accent' | 'info';
  className?: string;
}) {
  const map: Record<string, string> = {
    muted: 'text-muted bg-panel2 border-line',
    up: 'text-up bg-up-soft border-up/20',
    down: 'text-down bg-down-soft border-down/20',
    accent: 'text-accent bg-accent/10 border-accent/25',
    info: 'text-info bg-info/10 border-info/25',
  };
  return <span className={clsx('inline-flex items-center h-5 px-1.5 rounded text-xs font-medium border whitespace-nowrap', map[color], className)}>{children}</span>;
}
