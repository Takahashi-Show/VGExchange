'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCompact, formatPrice, formatPct } from '@/lib/format';
import type { DepthData, Pair, Ticker } from '@/lib/types';

export default function DepthChart({ depth, pair, ticker }: { depth: DepthData | null; pair: Pair; ticker?: Ticker }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 280, h: 150 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) setSize({ w, h });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const chart = useMemo(() => {
    const W = size.w;
    const H = size.h;
    const padX = 6;
    const padTop = 6;
    const padBottom = 18;
    const n = 10;
    const bids = (depth?.bids || []).slice(0, n);
    const asks = (depth?.asks || []).slice(0, n);
    if (!bids.length || !asks.length) return null;
    let bc = 0;
    const bidLevels = bids.map(([p, q]) => {
      bc += q;
      return { price: p, cum: bc };
    });
    let ac = 0;
    const askLevels = asks.map(([p, q]) => {
      ac += q;
      return { price: p, cum: ac };
    });
    const maxCum = Math.max(bc, ac, 1e-12);
    const mid = (bidLevels[0].price + askLevels[0].price) / 2;
    const half = W / 2 - padX;
    const step = half / n;
    const plotH = H - padTop - padBottom;
    const yOf = (cum: number) => padTop + (1 - cum / maxCum) * plotH;
    const midX = W / 2;

    const bidPts: [number, number][] = [[padX, H - padBottom]];
    for (let i = bidLevels.length - 1; i >= 0; i--) {
      const x = midX - (i + 1) * step;
      const y = yOf(bidLevels[i].cum);
      bidPts.push([x, y]);
      const nextX = i === 0 ? midX : midX - i * step;
      bidPts.push([nextX, y]);
    }
    bidPts.push([midX, H - padBottom]);

    const askPts: [number, number][] = [[midX, H - padBottom], [midX, yOf(askLevels[0].cum)]];
    for (let i = 0; i < askLevels.length; i++) {
      const x = midX + (i + 1) * step;
      const y = yOf(askLevels[i].cum);
      askPts.push([x, y]);
      const nextX = i === askLevels.length - 1 ? W - padX : midX + (i + 2) * step;
      askPts.push([nextX, y]);
    }
    askPts.push([W - padX, H - padBottom]);

    const toPath = (pts: [number, number][]) => pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const bestBid = bidLevels[0].price;
    const bestAsk = askLevels[0].price;
    const spreadPct = bestAsk > 0 ? ((bestAsk - bestBid) / bestAsk) * 100 : 0;
    return { W, H, midX, mid, padBottom, bidPath: toPath(bidPts), askPath: toPath(askPts), maxCum, spreadPct, bestBid, bestAsk };
  }, [depth, size]);

  return (
    <div className="flex-1 min-w-[220px] h-full flex flex-col bg-panel">
      <div className="h-[30px] shrink-0 flex items-center justify-between px-3">
        <span className="text-sm font-semibold text-ink">深度图</span>
        <span className="text-2xs text-muted2 num">{ticker ? formatPct(chart?.spreadPct ?? 0, 2, false) : '--'} 价差</span>
      </div>
      <div ref={boxRef} className="flex-1 min-h-0 relative mx-1">
        {chart ? (
          <svg width={chart.W} height={chart.H} className="absolute inset-0">
            <defs>
              <linearGradient id="depth-bid" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--up)" stopOpacity="0.32" />
                <stop offset="100%" stopColor="var(--up)" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="depth-ask" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--down)" stopOpacity="0.32" />
                <stop offset="100%" stopColor="var(--down)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <line x1={chart.midX} y1={4} x2={chart.midX} y2={chart.H - chart.padBottom} stroke="var(--line2)" strokeDasharray="3 3" strokeWidth="1" />
            <path d={`${chart.bidPath} Z`} fill="url(#depth-bid)" />
            <path d={chart.bidPath} fill="none" stroke="var(--up)" strokeWidth="1.4" strokeLinejoin="round" />
            <path d={`${chart.askPath} Z`} fill="url(#depth-ask)" />
            <path d={chart.askPath} fill="none" stroke="var(--down)" strokeWidth="1.4" strokeLinejoin="round" />
            <text x={8} y={chart.H - 5} fill="var(--up)" fontSize="10" className="num">买一 {formatPrice(chart.bestBid, pair.price_precision)}</text>
            <text x={chart.W - 8} y={chart.H - 5} fill="var(--down)" fontSize="10" textAnchor="end" className="num">卖一 {formatPrice(chart.bestAsk, pair.price_precision)}</text>
            <text x={chart.midX} y={12} fill="var(--muted)" fontSize="10" textAnchor="middle" className="num">中间价 {formatPrice(chart.mid, pair.price_precision)}</text>
          </svg>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-[86%] h-[60%] skeleton" />
          </div>
        )}
      </div>
      <div className="h-[18px] px-3 flex items-center justify-between text-2xs text-muted2 shrink-0">
        <span>买盘累计 <span className="text-up num">{formatCompact(chart ? (depth?.bids || []).slice(0, 10).reduce((s, b) => s + b[1], 0) : 0)}</span> {pair.base}</span>
        <span>卖盘累计 <span className="text-down num">{formatCompact(chart ? (depth?.asks || []).slice(0, 10).reduce((s, a) => s + a[1], 0) : 0)}</span> {pair.base}</span>
      </div>
    </div>
  );
}
