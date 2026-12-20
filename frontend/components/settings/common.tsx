'use client';

import { ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/lib/store/toast';

export function SectionHeader({ title, desc, action }: { title: string; desc?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
      <div>
        <h2 className="text-[20px] font-bold tracking-tight text-ink">{title}</h2>
        {desc && <p className="text-sm text-muted mt-1 leading-relaxed max-w-[720px]">{desc}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function SettingCard({ title, desc, children, className, action }: { title?: string; desc?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={`panel ${className || ''}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-line">
          <div>
            {title && <h3 className="text-md font-semibold text-ink">{title}</h3>}
            {desc && <p className="text-xs text-muted mt-0.5 leading-relaxed">{desc}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function CopyButton({ text, label = '复制', className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('已复制到剪贴板');
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error('复制失败', '请手动选择文本复制');
    }
  };
  return (
    <button type="button" onClick={onCopy} className={`inline-flex items-center gap-1 text-xs text-muted hover:text-accent transition-colors ${className || ''}`}>
      {copied ? <Check size={12} className="text-up" /> : <Copy size={12} />} {copied ? '已复制' : label}
    </button>
  );
}

export const inputCls = 'input h-10';
export const selectCls = 'input h-10';
