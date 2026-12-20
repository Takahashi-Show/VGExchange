'use client';

import { ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import clsx from 'clsx';

export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 440,
  danger = false,
  closeOnOverlay = true,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  danger?: boolean;
  closeOnOverlay?: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!mounted || !open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 animate-fadeIn"
      style={{ background: 'rgba(0,0,0,0.62)', backdropFilter: 'blur(3px)' }}
      onMouseDown={(e) => {
        if (closeOnOverlay && e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full bg-panel border border-line2 rounded-xl shadow-2xl animate-slideIn max-h-[90vh] flex flex-col"
        style={{ maxWidth: width, boxShadow: 'var(--shadow)' }}
      >
        {(title || subtitle) && (
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
            <div>
              <div className={clsx('text-[16px] font-semibold', danger ? 'text-down' : 'text-ink')}>{title}</div>
              {subtitle && <div className="text-sm text-muted mt-1 leading-relaxed">{subtitle}</div>}
            </div>
            <button onClick={onClose} className="text-muted hover:text-ink p-1 -mr-1 -mt-1 rounded hover:bg-[var(--hover)]" aria-label="关闭">
              <X size={18} />
            </button>
          </div>
        )}
        <div className="px-5 py-3 overflow-y-auto scroll-thin flex-1">{children}</div>
        {footer && <div className="px-5 pb-5 pt-3 flex items-center justify-end gap-2.5">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}
