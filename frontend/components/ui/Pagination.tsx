'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= 0) return null;
  const cur = Math.min(page, pages);
  const nums: number[] = [];
  const start = Math.max(1, Math.min(cur - 2, pages - 4));
  const end = Math.min(pages, start + 4);
  for (let i = start; i <= end; i++) nums.push(i);
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-3 text-sm text-muted flex-wrap">
      <span>
        共 <span className="text-ink num">{total}</span> 条记录
      </span>
      <div className="flex items-center gap-1">
        <button className="btn btn-ghost btn-sm px-1.5" disabled={cur <= 1} onClick={() => onChange(cur - 1)} aria-label="上一页">
          <ChevronLeft size={15} />
        </button>
        {nums.map((n) => (
          <button
            key={n}
            onClick={() => onChange(n)}
            className={`h-7 min-w-[28px] px-2 rounded text-sm num transition-colors ${n === cur ? 'bg-accent text-accent-ink font-semibold' : 'text-muted hover:text-ink hover:bg-[var(--hover)]'}`}
          >
            {n}
          </button>
        ))}
        <button className="btn btn-ghost btn-sm px-1.5" disabled={cur >= pages} onClick={() => onChange(cur + 1)} aria-label="下一页">
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}
