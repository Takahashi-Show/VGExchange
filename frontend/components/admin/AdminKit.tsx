'use client';

import { ReactNode, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { downloadFile, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';

export function AdminHeader({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-ink">{title}</h1>
        {desc && <p className="text-sm text-muted mt-1 leading-relaxed">{desc}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label, value, sub, icon, accent,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  accent?: 'up' | 'down' | 'info' | 'accent' | 'muted';
}) {
  const colorMap: Record<string, string> = {
    up: 'text-up bg-up/10 border-up/25',
    down: 'text-down bg-down/10 border-down/25',
    info: 'text-info bg-info/10 border-info/25',
    accent: 'text-accent bg-accent/10 border-accent/25',
    muted: 'text-muted bg-panel2 border-line',
  };
  return (
    <div className="panel p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted">{label}</span>
        {icon && <span className={`w-7 h-7 rounded-lg border flex items-center justify-center ${colorMap[accent || 'muted']}`}>{icon}</span>}
      </div>
      <div className="text-[19px] sm:text-[22px] font-bold text-ink num mt-1.5 leading-tight break-words">{value}</div>
      {sub && <div className="text-[11px] text-muted mt-1 leading-relaxed">{sub}</div>}
    </div>
  );
}

export function CsvExportButton({
  resource, filename, params, label = '导出 CSV',
}: {
  resource: string;
  filename: string;
  params?: Record<string, string | number | undefined | null>;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    const query = qs.toString();
    setBusy(true);
    try {
      await downloadFile(`/admin/export/${resource}${query ? `?${query}` : ''}`, filename);
      toast.success('导出成功', `已下载 ${filename}`);
    } catch (e) {
      toast.error('导出失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className="btn btn-outline btn-sm h-8" onClick={run} disabled={busy}>
      {busy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} {label}
    </button>
  );
}

export function AdminTable({ head, children, footer }: { head: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto scroll-thin">
        <table className="table-vg w-full min-w-[720px]">
          <thead>
            <tr>{head}</tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
      {footer}
    </div>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="panel p-3 mb-3 flex flex-wrap items-end gap-2.5">{children}</div>;
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 ${className || ''}`}>
      <span className="text-[11px] text-muted">{label}</span>
      {children}
    </label>
  );
}

export function EmptyRow({ colSpan, text = '暂无数据' }: { colSpan: number; text?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="text-center text-muted py-10 text-sm">{text}</td>
    </tr>
  );
}

export function LoadingRow({ colSpan }: { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="text-center text-muted py-10 text-sm">
        <Loader2 size={18} className="animate-spin inline-block" />
      </td>
    </tr>
  );
}
