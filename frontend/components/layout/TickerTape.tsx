'use client';

import Link from 'next/link';
import { useMarketStore } from '@/lib/store/market';
import { formatPrice, formatPct, shortSymbol } from '@/lib/format';

export default function TickerTape() {
  const tickers = useMarketStore((s) => s.tickers);
  const pairs = useMarketStore((s) => s.pairs);
  const ordered = pairs.length
    ? pairs.slice(0, 16).map((p) => tickers[p.symbol]).filter(Boolean)
    : Object.values(tickers).slice(0, 16);

  if (!ordered.length) {
    return (
      <div className="h-[30px] border-b border-line bg-panel flex items-center px-4 gap-6 overflow-hidden">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton h-3 w-28 shrink-0" />
        ))}
      </div>
    );
  }
  const items = [...ordered, ...ordered];
  return (
    <div className="h-[30px] border-b border-line bg-panel overflow-hidden marquee-wrap relative">
      <div className="marquee-track h-[30px] items-center">
        {items.map((t, i) => {
          const up = t.changePct24h >= 0;
          return (
            <Link
              key={`${t.symbol}-${i}`}
              href={`/trade/${t.symbol}`}
              className="inline-flex items-center gap-1.5 px-4 h-full text-xs hover:bg-[var(--hover)] transition-colors shrink-0"
            >
              <span className="text-ink font-medium">{shortSymbol(t.symbol)}</span>
              <span className="text-muted num">{formatPrice(t.last)}</span>
              <span className={`num font-medium ${up ? 'text-up' : 'text-down'}`}>{formatPct(t.changePct24h)}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
