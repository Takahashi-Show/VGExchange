'use client';

import { useMemo, useState } from 'react';
import { formatCompact, formatPct, formatPrice, formatQty } from '@/lib/format';
import type { DepthData, Pair, Ticker } from '@/lib/types';

export default function OrderBook({ depth, pair, ticker }: { depth: DepthData | null; pair: Pair; ticker?: Ticker }) {
  const [mode, setMode] = useState<'both' | 'bids' | 'asks'>('both');
  const levels = 6;

  const { asks, bids, maxCum, spread, spreadPct } = useMemo(() => {
    let rawAsks: [number, number, number][] = [];
    let rawBids: [number, number, number][] = [];
    if (depth && depth.asks.length && depth.bids.length) {
      rawAsks = depth.asks.slice(0, levels);
      rawBids = depth.bids.slice(0, levels);
    } else if (ticker) {
      rawAsks = [[ticker.ask || ticker.last, ticker.askSz || 0, 1]];
      rawBids = [[ticker.bid || ticker.last, ticker.bidSz || 0, 1]];
    }
    let cum = 0;
    const askRows = rawAsks.map(([p, q, n]) => {
      cum += q;
      return { price: p, qty: q, orders: n, cum };
    });
    let bidCum = 0;
    const bidRows = rawBids.map(([p, q, n]) => {
      bidCum += q;
      return { price: p, qty: q, orders: n, cum: bidCum };
    });
    const maxCum = Math.max(cum, bidCum, 1e-12);
    const bestAsk = rawAsks[0]?.[0] || ticker?.ask || 0;
    const bestBid = rawBids[0]?.[0] || ticker?.bid || 0;
    const sp = bestAsk - bestBid;
    const spPct = bestAsk > 0 ? (sp / bestAsk) * 100 : 0;
    return { asks: askRows, bids: bidRows, maxCum, spread: sp, spreadPct: spPct };
  }, [depth, ticker, levels]);

  const qtyDecimals = Math.min(pair.qty_precision, 4);
  const fmtQty = (v: number) => (v >= 100000 ? formatCompact(v, 2) : formatQty(v, qtyDecimals));
  const askDisplay = [...asks].reverse();
  const up = (ticker?.changePct24h ?? 0) >= 0;

  return (
    <div className="w-[248px] shrink-0 h-full flex flex-col border-r border-line bg-panel">
      <div className="h-[30px] shrink-0 flex items-center justify-between px-3">
        <span className="text-sm font-semibold text-ink">盘口</span>
        <div className="flex items-center gap-0.5">
          {(['both', 'bids', 'asks'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-1.5 h-5 rounded text-2xs transition-colors ${mode === m ? 'bg-panel3 text-ink' : 'text-muted2 hover:text-muted'}`}
            >
              {m === 'both' ? '双向' : m === 'bids' ? '买盘' : '卖盘'}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 px-3 h-[18px] text-2xs text-muted2 shrink-0">
        <span>价格({pair.quote})</span>
        <span className="text-right">数量({pair.base})</span>
        <span className="text-right">累计</span>
      </div>
      <div className="flex-1 min-h-0 flex flex-col justify-center px-0.5">
        {mode !== 'bids' && (
          <div>
            {askDisplay.map((row, i) => (
              <div key={`a-${row.price}-${i}`} className="relative h-[16px] flex items-center px-2.5 text-xs num">
                <span className="depth-bar bg-down" style={{ width: `${(row.cum / maxCum) * 100}%` }} />
                <span className="w-1/3 text-down relative z-10">{formatPrice(row.price, pair.price_precision)}</span>
                <span className="w-1/3 text-right text-ink/90 relative z-10">{fmtQty(row.qty)}</span>
                <span className="w-1/3 text-right text-muted relative z-10">{fmtQty(row.cum)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="h-[24px] flex items-center justify-between px-2.5 my-0.5 border-y border-line/70 bg-panel2/50">
          <span className={`text-md font-semibold num ${up ? 'text-up' : 'text-down'}`}>{ticker ? formatPrice(ticker.last, pair.price_precision) : '--'}</span>
          <span className="text-2xs text-muted num">价差 {spread > 0 ? formatPrice(spread, pair.price_precision) : '--'} ({formatPct(spreadPct, 2, false)})</span>
        </div>
        {mode !== 'asks' && (
          <div>
            {bids.map((row, i) => (
              <div key={`b-${row.price}-${i}`} className="relative h-[16px] flex items-center px-2.5 text-xs num">
                <span className="depth-bar bg-up" style={{ width: `${(row.cum / maxCum) * 100}%` }} />
                <span className="w-1/3 text-up relative z-10">{formatPrice(row.price, pair.price_precision)}</span>
                <span className="w-1/3 text-right text-ink/90 relative z-10">{fmtQty(row.qty)}</span>
                <span className="w-1/3 text-right text-muted relative z-10">{fmtQty(row.cum)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="h-[18px] px-3 flex items-center justify-between text-2xs text-muted2 shrink-0">
        <span>{depth?.source === 'okx' ? 'OKX 实时深度' : depth?.source === 'simulated' ? '模拟深度' : '深度加载中'}</span>
        <span>买一 {ticker ? formatPrice(ticker.bid, pair.price_precision) : '--'}</span>
      </div>
    </div>
  );
}
