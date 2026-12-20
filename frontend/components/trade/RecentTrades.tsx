'use client';

import { formatCompact, formatPrice, formatTime, formatQty } from '@/lib/format';
import type { Pair, PublicTrade } from '@/lib/types';

export default function RecentTrades({ trades, pair }: { trades: PublicTrade[]; pair: Pair }) {
  const rows = trades.slice(0, 9);
  const qtyDecimals = Math.min(pair.qty_precision, 4);
  const fmtQty = (v: number) => (v >= 100000 ? formatCompact(v, 2) : formatQty(v, qtyDecimals));
  return (
    <div className="flex-1 min-w-[190px] h-full flex flex-col border-r border-line bg-panel">
      <div className="h-[30px] shrink-0 flex items-center justify-between px-3">
        <span className="text-sm font-semibold text-ink">最新成交</span>
        <span className="text-2xs text-muted2">实时逐笔</span>
      </div>
      <div className="grid grid-cols-3 px-3 h-[18px] text-2xs text-muted2 shrink-0">
        <span>价格({pair.quote})</span>
        <span className="text-right">数量({pair.base})</span>
        <span className="text-right">时间</span>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden px-0.5">
        {rows.length === 0
          ? Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-[20px] flex items-center gap-3 px-2.5">
                <div className="skeleton h-3 flex-1" />
                <div className="skeleton h-3 w-14" />
                <div className="skeleton h-3 w-12" />
              </div>
            ))
          : rows.map((t, i) => (
              <div key={`${t.id}-${i}`} className="h-[20px] flex items-center px-2.5 text-xs num">
                <span className={`w-[38%] ${t.side === 'buy' ? 'text-up' : 'text-down'}`}>{formatPrice(t.price, pair.price_precision)}</span>
                <span className="w-[32%] text-right text-ink/90">{fmtQty(t.qty)}</span>
                <span className="w-[30%] text-right text-muted">{formatTime(t.ts)}</span>
              </div>
            ))}
      </div>
      <div className="h-[18px] px-3 flex items-center justify-between text-2xs text-muted2 shrink-0">
        <span className="flex items-center gap-2">
          <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-up" /> 买</span>
          <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-sm bg-down" /> 卖</span>
        </span>
        <span>按时间倒序</span>
      </div>
    </div>
  );
}
