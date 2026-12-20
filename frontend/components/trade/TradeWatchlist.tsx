'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Star } from 'lucide-react';
import CoinIcon from '../ui/CoinIcon';
import { useMarketStore } from '@/lib/store/market';
import { formatPct, formatPrice, shortSymbol } from '@/lib/format';
import type { User } from '@/lib/types';

interface Props {
  symbol: string;
  watchlist: string[];
  onToggle: (symbol: string) => void;
  user: User | null;
}

export default function TradeWatchlist({ symbol, watchlist, onToggle, user }: Props) {
  const router = useRouter();
  const pairs = useMarketStore((s) => s.pairs);
  const tickers = useMarketStore((s) => s.tickers);
  const [q, setQ] = useState('');

  const popular = useMemo(() => pairs.filter((p) => p.quote === 'USDT' && p.enabled).slice(0, 18).map((p) => p.symbol), [pairs]);
  const query = q.trim().toLowerCase();
  const match = (s: string) => !query || s.toLowerCase().includes(query);
  const favList = watchlist.filter(match);
  const popularList = popular.filter((s) => !watchlist.includes(s) && match(s));

  const renderRow = (sym: string) => {
    const t = tickers[sym];
    const pair = pairs.find((p) => p.symbol === sym);
    if (!t) return null;
    const up = t.changePct24h >= 0;
    const active = sym === symbol;
    const starred = watchlist.includes(sym);
    return (
      <div
        key={sym}
        onClick={() => router.push(`/trade/${sym}`)}
        className={`group flex items-center gap-2 px-2 py-2 cursor-pointer transition-colors relative ${active ? 'bg-panel2' : 'hover:bg-[var(--hover)]'}`}
      >
        {active && <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-accent" />}
        <button
          onClick={(e) => { e.stopPropagation(); onToggle(sym); }}
          className={`p-0.5 shrink-0 rounded ${starred ? 'text-accent' : 'text-muted2 opacity-0 group-hover:opacity-100 hover:text-muted'}`}
          aria-label="自选"
        >
          <Star size={12} fill={starred ? 'currentColor' : 'none'} />
        </button>
        <CoinIcon code={pair?.base || sym.split('-')[0]} size={20} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-ink leading-4 truncate">{shortSymbol(sym)}</div>
          <div className="text-2xs text-muted num leading-4 mt-0.5">{formatPrice(t.last, pair?.price_precision)}</div>
        </div>
        <span className={`text-xs num font-medium px-1 rounded py-0.5 ${up ? 'text-up bg-up-soft' : 'text-down bg-down-soft'}`}>{formatPct(t.changePct24h)}</span>
      </div>
    );
  };

  return (
    <aside className="hidden xl:flex w-[224px] shrink-0 flex-col border-r border-line bg-panel min-h-0 h-full">
      <div className="px-3 pt-3 pb-2 shrink-0">
        <div className="flex items-center justify-between mb-2">
          <span className="text-md font-semibold text-ink">自选</span>
          <span className="text-xs text-muted2">{watchlist.length} / {pairs.length}</span>
        </div>
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索交易对"
            className="w-full h-8 rounded bg-[var(--input)] border border-line pl-7 pr-2 text-sm placeholder:text-muted2 focus:border-accent/60"
          />
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin pb-2">
        {!user && (
          <div className="mx-3 mb-2 rounded-md bg-panel2 border border-line px-2.5 py-2 text-xs text-muted leading-relaxed">
            <button onClick={() => router.push('/login')} className="text-accent hover:underline">登录</button> 后可同步您的自选列表
          </div>
        )}
        {favList.length > 0 && (
          <>
            <div className="px-3 py-1.5 text-2xs text-muted2 tracking-wider">我的自选</div>
            {favList.map(renderRow)}
          </>
        )}
        {favList.length === 0 && query && (
          <div className="px-3 py-4 text-sm text-muted">自选列表中无匹配结果</div>
        )}
        {popularList.length > 0 && (
          <>
            <div className="px-3 py-1.5 mt-1 text-2xs text-muted2 tracking-wider flex items-center justify-between">
              <span>{favList.length > 0 ? '热门币种' : '热门交易对'}</span>
              <span className="text-muted2">24h 涨跌</span>
            </div>
            {popularList.map(renderRow)}
          </>
        )}
      </div>
      <div className="px-3 py-2 border-t border-line text-2xs text-muted2 flex items-center gap-1.5 shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-up animate-pulse" /> 点击星标添加自选
      </div>
    </aside>
  );
}
