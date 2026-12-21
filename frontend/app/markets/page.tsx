'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDown, ArrowUp, ArrowUpDown, BarChart3, ChevronRight, Coins, Flame, LineChart,
  Search, Star, TrendingDown, TrendingUp, RefreshCw,
} from 'lucide-react';
import CoinIcon, { CoinPairIcon } from '@/components/ui/CoinIcon';
import Sparkline from '@/components/ui/Sparkline';
import { EmptyState, Skeleton, TableSkeleton } from '@/components/ui/Bits';
import { useMarketStore } from '@/lib/store/market';
import { useAuthStore } from '@/lib/store/auth';
import { toast } from '@/lib/store/toast';
import { api } from '@/lib/api';
import { formatCompact, formatPct, formatPrice, formatTime, shortSymbol } from '@/lib/format';
import type { Pair, Ticker } from '@/lib/types';

type Cat = 'all' | 'favorite' | 'main' | 'layer1' | 'meme' | 'stable' | 'defi';
type SortKey = 'price' | 'change' | 'volume';

const CATS: { key: Cat; label: string }[] = [
  { key: 'all', label: '全部币种' },
  { key: 'favorite', label: '我的自选' },
  { key: 'main', label: '主流币' },
  { key: 'layer1', label: '公链 Layer1' },
  { key: 'meme', label: 'Meme 币' },
  { key: 'stable', label: '稳定币' },
  { key: 'defi', label: 'DeFi 概念' },
];

const KIND_LABEL: Record<string, string> = { main: '主流', layer1: '公链', meme: 'Meme', stable: '稳定币', defi: 'DeFi' };

export default function MarketsPage() {
  const router = useRouter();
  const tickers = useMarketStore((s) => s.tickers);
  const pairs = useMarketStore((s) => s.pairs);
  const currencies = useMarketStore((s) => s.currencies);
  const status = useMarketStore((s) => s.status);
  const wsStatus = useMarketStore((s) => s.wsStatus);
  const refreshTickers = useMarketStore((s) => s.refreshTickers);
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);

  const [cat, setCat] = useState<Cat>('all');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('volume');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [sparklines, setSparklines] = useState<Record<string, number[]>>({});
  const [rankTab, setRankTab] = useState<'gainers' | 'losers' | 'volume'>('gainers');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    refreshTickers();
    let alive = true;
    const loadSpark = () => {
      api<{ sparklines: Record<string, number[]> }>('/market/sparklines', { auth: false })
        .then((res) => {
          if (alive) setSparklines(res.sparklines || {});
        })
        .catch(() => undefined);
    };
    loadSpark();
    const timer = setInterval(loadSpark, 60000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [refreshTickers]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      setWatchlist([]);
      return;
    }
    api<{ symbols: string[] }>('/account/watchlist')
      .then((res) => setWatchlist(res.symbols || []))
      .catch(() => undefined);
  }, [user, ready]);

  const rows = useMemo(() => {
    const list = pairs
      .filter((p) => p.enabled)
      .map((p) => ({ pair: p, ticker: tickers[p.symbol] }))
      .filter((x): x is { pair: Pair; ticker: Ticker } => Boolean(x.ticker));
    const q = search.trim().toLowerCase();
    const filtered = list.filter(({ pair }) => {
      if (cat === 'favorite' && !watchlist.includes(pair.symbol)) return false;
      if (cat !== 'all' && cat !== 'favorite' && pair.kind !== cat) return false;
      if (!q) return true;
      const name = currencies.find((c) => c.code === pair.base)?.name || '';
      return pair.symbol.toLowerCase().includes(q) || pair.base.toLowerCase().includes(q) || name.toLowerCase().includes(q);
    });
    const dir = sortDir === 'desc' ? -1 : 1;
    filtered.sort((a, b) => {
      if (sortKey === 'price') return (a.ticker.last - b.ticker.last) * dir;
      if (sortKey === 'change') return (a.ticker.changePct24h - b.ticker.changePct24h) * dir;
      return (a.ticker.volQuote24h - b.ticker.volQuote24h) * dir;
    });
    return filtered;
  }, [pairs, tickers, cat, search, sortKey, sortDir, watchlist, currencies]);

  const usdtTickers = useMemo(
    () => pairs.filter((p) => p.quote === 'USDT' && p.kind !== 'stable').map((p) => tickers[p.symbol]).filter(Boolean) as Ticker[],
    [pairs, tickers]
  );
  const stats = useMemo(() => {
    const all = pairs.map((p) => tickers[p.symbol]).filter(Boolean) as Ticker[];
    const vol = all.reduce((s, t) => s + (t.volQuote24h || 0), 0);
    const gainers = all.filter((t) => t.changePct24h > 0).length;
    const losers = all.filter((t) => t.changePct24h < 0).length;
    const sorted = [...usdtTickers].sort((a, b) => b.changePct24h - a.changePct24h);
    return { vol, gainers, losers, top: sorted[0], bottom: sorted[sorted.length - 1] };
  }, [pairs, tickers, usdtTickers]);

  const ranked = useMemo(() => {
    const arr = [...usdtTickers];
    if (rankTab === 'gainers') arr.sort((a, b) => b.changePct24h - a.changePct24h);
    else if (rankTab === 'losers') arr.sort((a, b) => a.changePct24h - b.changePct24h);
    else arr.sort((a, b) => b.volQuote24h - a.volQuote24h);
    return arr.slice(0, 7);
  }, [usdtTickers, rankTab]);

  const toggleWatch = async (e: React.MouseEvent, symbol: string) => {
    e.stopPropagation();
    if (!user) {
      toast.info('请先登录', '登录后即可管理您的自选列表');
      router.push('/login');
      return;
    }
    const exists = watchlist.includes(symbol);
    setWatchlist((prev) => (exists ? prev.filter((s) => s !== symbol) : [...prev, symbol]));
    try {
      if (exists) await api(`/account/watchlist/${symbol}`, { method: 'DELETE' });
      else await api('/account/watchlist', { method: 'POST', body: { symbol } });
      toast.success(exists ? '已从自选移除' : '已加入自选', shortSymbol(symbol));
    } catch (err: any) {
      setWatchlist((prev) => (exists ? [...prev, symbol] : prev.filter((s) => s !== symbol)));
      toast.error('操作失败', err?.message);
    }
  };

  const changeSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const manualRefresh = async () => {
    setRefreshing(true);
    await refreshTickers();
    setTimeout(() => setRefreshing(false), 500);
  };

  const catCount = (key: Cat) => {
    if (key === 'all') return pairs.filter((p) => p.enabled).length;
    if (key === 'favorite') return watchlist.length;
    return pairs.filter((p) => p.enabled && p.kind === key).length;
  };

  const live = wsStatus === 'live' && !status.degraded;
  const loading = pairs.length === 0 || Object.keys(tickers).length === 0;

  return (
    <div className="max-w-[1680px] mx-auto px-3 sm:px-5 py-5">
      {/* header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[26px] font-bold tracking-tight">行情</h1>
            <span className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-full border text-xs ${live ? 'border-up/25 bg-up-soft text-up' : 'border-accent/25 bg-accent/10 text-accent'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${live ? 'bg-up animate-pulse' : 'bg-accent'}`} />
              {live ? '实时行情 · OKX' : status.source === 'simulated' ? '模拟兜底行情' : '行情重连中'}
            </span>
          </div>
          <p className="text-md text-muted mt-1">追踪全球加密货币实时价格、24h 涨跌与成交额，数据每 2 秒更新</p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 lg:w-[300px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input h-10 pl-9 pr-3"
              placeholder="搜索币种，如 BTC、PEPE、Solana"
            />
          </div>
          <button onClick={manualRefresh} className="btn btn-outline h-10 w-10 px-0" title="刷新行情" aria-label="刷新行情">
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* stat cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-5">
        <div className="panel p-4 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted">24h 全网成交额</span>
            <BarChart3 size={16} className="text-accent" />
          </div>
          <div className="text-[24px] font-bold num mt-2 tracking-tight">${formatCompact(stats.vol)}</div>
          <div className="text-xs text-muted mt-1">覆盖 {pairs.length} 个现货交易对 · {wsStatus === 'live' ? 'WebSocket 实时推送' : '轮询更新中'}</div>
        </div>
        <div className="panel p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted">市场涨跌分布</span>
            <TrendingUp size={16} className="text-up" />
          </div>
          <div className="flex items-end gap-2 mt-2">
            <span className="text-[24px] font-bold num text-up">{stats.gainers}</span>
            <span className="text-sm text-muted mb-1">涨 /</span>
            <span className="text-[24px] font-bold num text-down">{stats.losers}</span>
            <span className="text-sm text-muted mb-1">跌</span>
          </div>
          <div className="flex h-1.5 rounded-full overflow-hidden mt-2.5 bg-line">
            <span className="bg-up" style={{ width: `${stats.gainers + stats.losers ? (stats.gainers / (stats.gainers + stats.losers)) * 100 : 50}%` }} />
            <span className="bg-down flex-1" />
          </div>
        </div>
        <div className="panel p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted">24h 领涨币种</span>
            <Flame size={16} className="text-up" />
          </div>
          {stats.top ? (
            <>
              <div className="flex items-center gap-2 mt-2.5">
                <CoinIcon code={stats.top.base} size={24} />
                <span className="text-lg font-bold">{shortSymbol(stats.top.symbol)}</span>
                <span className="text-sm text-muted num ml-auto">{formatPrice(stats.top.last)}</span>
              </div>
              <div className="text-sm num text-up mt-1.5 font-medium">{formatPct(stats.top.changePct24h)} <span className="text-muted font-normal">· 24h 成交额 ${formatCompact(stats.top.volQuote24h)}</span></div>
            </>
          ) : (
            <Skeleton className="h-8 mt-3" />
          )}
        </div>
        <div className="panel p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted">24h 领跌币种</span>
            <TrendingDown size={16} className="text-down" />
          </div>
          {stats.bottom ? (
            <>
              <div className="flex items-center gap-2 mt-2.5">
                <CoinIcon code={stats.bottom.base} size={24} />
                <span className="text-lg font-bold">{shortSymbol(stats.bottom.symbol)}</span>
                <span className="text-sm text-muted num ml-auto">{formatPrice(stats.bottom.last)}</span>
              </div>
              <div className="text-sm num text-down mt-1.5 font-medium">{formatPct(stats.bottom.changePct24h)} <span className="text-muted font-normal">· 24h 成交额 ${formatCompact(stats.bottom.volQuote24h)}</span></div>
            </>
          ) : (
            <Skeleton className="h-8 mt-3" />
          )}
        </div>
      </div>

      <div className="flex gap-4 items-start">
        {/* left categories */}
        <aside className="hidden lg:block w-[196px] shrink-0 panel p-2 sticky top-[102px]">
          <div className="px-2.5 py-2 text-xs text-muted2 tracking-wider">币种分类</div>
          {CATS.map((c) => (
            <button
              key={c.key}
              onClick={() => setCat(c.key)}
              className={`w-full flex items-center justify-between px-2.5 h-9 rounded text-base transition-colors ${
                cat === c.key ? 'bg-panel3 text-ink font-medium' : 'text-muted hover:text-ink hover:bg-[var(--hover)]'
              }`}
            >
              <span className="flex items-center gap-2">
                {c.key === 'favorite' ? <Star size={14} className={cat === c.key ? 'text-accent' : ''} /> : c.key === 'meme' ? <Flame size={14} /> : c.key === 'stable' ? <Coins size={14} /> : <LineChart size={14} />}
                {c.label}
              </span>
              <span className="text-xs text-muted2 num">{catCount(c.key)}</span>
            </button>
          ))}
          <div className="my-2 border-t border-line" />
          <div className="px-2.5 py-2 text-xs text-muted2 tracking-wider">快捷入口</div>
          <button onClick={() => router.push('/futures')} className="menu-item w-full text-left"><TrendingUp size={14} /> 永续合约行情 <ChevronRight size={13} className="ml-auto" /></button>
          <button onClick={() => router.push('/leverage')} className="menu-item w-full text-left"><Coins size={14} /> 杠杆交易市场 <ChevronRight size={13} className="ml-auto" /></button>
          <button onClick={() => router.push('/trade/BTC-USDT')} className="menu-item w-full text-left"><BarChart3 size={14} /> BTC/USDT 交易页 <ChevronRight size={13} className="ml-auto" /></button>
        </aside>

        {/* main table */}
        <div className="flex-1 min-w-0 panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 border-b border-line overflow-x-auto no-scrollbar">
            <div className="flex items-center">
              {CATS.slice(0, 5).map((c) => (
                <button key={c.key} onClick={() => setCat(c.key)} className={`tab ${cat === c.key ? 'tab-active' : ''}`}>
                  {c.label}
                  {c.key === 'favorite' && watchlist.length > 0 && <span className="text-xs text-accent num">{watchlist.length}</span>}
                </button>
              ))}
            </div>
            <div className="hidden md:flex items-center gap-1.5 text-xs text-muted shrink-0">
              <span className={`w-1.5 h-1.5 rounded-full ${live ? 'bg-up animate-pulse' : 'bg-accent'}`} />
              {status.last_success_at ? `更新于 ${formatTime(status.last_success_at)}` : status.message}
            </div>
          </div>

          {status.degraded && (
            <div className="px-4 py-2 bg-accent/10 border-b border-accent/20 text-sm text-accent flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" /> {status.message}
            </div>
          )}

          {loading ? (
            <TableSkeleton rows={10} cols={7} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<Search size={36} />}
              title={cat === 'favorite' && !search ? '自选列表为空' : '没有找到匹配的币种'}
              description={cat === 'favorite' && !search ? '点击币种左侧的星标，将常用交易对加入自选列表，随时跟踪行情。' : '试试更换搜索关键词或切换其他币种分类。'}
              action={<button className="btn btn-outline btn-sm" onClick={() => { setSearch(''); setCat('all'); }}>查看全部币种</button>}
            />
          ) : (
            <div className="overflow-x-auto scroll-thin">
              <table className="table-vg min-w-full sm:min-w-[680px] lg:min-w-[900px]">
                <thead>
                  <tr>
                    <th className="sm:w-[230px]">币种</th>
                    <th className="text-right">
                      <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => changeSort('price')}>最新价 {sortKey === 'price' ? (sortDir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : <ArrowUpDown size={12} className="opacity-50" />}</button>
                    </th>
                    <th className="text-right">
                      <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => changeSort('change')}>24h 涨跌幅 {sortKey === 'change' ? (sortDir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : <ArrowUpDown size={12} className="opacity-50" />}</button>
                    </th>
                    <th className="text-right hidden lg:table-cell">24h 最高 / 最低</th>
                    <th className="text-right hidden md:table-cell">24h 成交量</th>
                    <th className="text-right hidden sm:table-cell">
                      <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => changeSort('volume')}>24h 成交额 {sortKey === 'volume' ? (sortDir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : <ArrowUpDown size={12} className="opacity-50" />}</button>
                    </th>
                    <th className="text-right w-[120px] hidden lg:table-cell">24h 走势</th>
                    <th className="text-right w-[76px] hidden sm:table-cell">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ pair, ticker }) => {
                    const up = ticker.changePct24h >= 0;
                    const starred = watchlist.includes(pair.symbol);
                    return (
                      <tr key={pair.symbol} className="cursor-pointer" onClick={() => router.push(`/trade/${pair.symbol}`)}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <button
                              onClick={(e) => toggleWatch(e, pair.symbol)}
                              className={`p-0.5 rounded hover:bg-[var(--hover)] transition-colors ${starred ? 'text-accent' : 'text-muted2 hover:text-muted'}`}
                              aria-label="加入或移出自选"
                            >
                              <Star size={15} fill={starred ? 'currentColor' : 'none'} />
                            </button>
                            <CoinPairIcon symbol={pair.symbol} size={25} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-md text-ink">{pair.base}<span className="text-muted font-normal">/{pair.quote}</span></span>
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-xs text-muted truncate max-w-[64px] sm:max-w-[84px]">{currencies.find((c) => c.code === pair.base)?.name || pair.base}</span>
                                <span className="hidden sm:inline text-[10px] px-1 rounded bg-panel3 text-muted2 leading-4">{KIND_LABEL[pair.kind] || pair.kind}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="text-right num font-medium text-md">{formatPrice(ticker.last, pair.price_precision)}</td>
                        <td className="text-right">
                          <span className={`inline-flex items-center justify-end rounded px-1 sm:px-1.5 py-0.5 num text-sm sm:text-base font-medium min-w-0 sm:min-w-[78px] ${up ? 'text-up bg-up-soft' : 'text-down bg-down-soft'}`}>
                            {formatPct(ticker.changePct24h)}
                          </span>
                        </td>
                        <td className="text-right num text-sm hidden lg:table-cell">
                          <div className="text-ink">{formatPrice(ticker.high24h, pair.price_precision)}</div>
                          <div className="text-muted mt-0.5">{formatPrice(ticker.low24h, pair.price_precision)}</div>
                        </td>
                        <td className="text-right num text-sm hidden md:table-cell">
                          <div>{formatCompact(ticker.vol24h)} <span className="text-muted text-xs">{pair.base}</span></div>
                          <div className="text-muted text-xs mt-0.5">买一 {formatPrice(ticker.bid, pair.price_precision)}</div>
                        </td>
                        <td className="text-right num text-base hidden sm:table-cell">${formatCompact(ticker.volQuote24h)}</td>
                        <td className="text-right hidden lg:table-cell">
                          <div className="flex justify-end">
                            {sparklines[pair.symbol] ? <Sparkline values={sparklines[pair.symbol]} positive={up} width={96} height={32} /> : <Skeleton className="h-7 w-[88px]" />}
                          </div>
                        </td>
                        <td className="text-right hidden sm:table-cell">
                          <button
                            onClick={(e) => { e.stopPropagation(); router.push(`/trade/${pair.symbol}`); }}
                            className="btn btn-outline btn-sm text-xs"
                          >
                            交易
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* right rankings */}
        <aside className="hidden 2xl:block w-[292px] shrink-0 panel sticky top-[102px]">
          <div className="flex items-center border-b border-line px-2">
            {([['gainers', '涨幅榜'], ['losers', '跌幅榜'], ['volume', '成交额榜']] as const).map(([k, label]) => (
              <button key={k} onClick={() => setRankTab(k)} className={`tab flex-1 justify-center px-1 ${rankTab === k ? 'tab-active' : ''}`}>{label}</button>
            ))}
          </div>
          <div className="p-2">
            {ranked.length === 0 ? (
              <div className="p-4 space-y-2.5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-9" />)}</div>
            ) : (
              ranked.map((t, i) => {
                const pair = pairs.find((p) => p.symbol === t.symbol);
                return (
                  <button key={t.symbol} onClick={() => router.push(`/trade/${t.symbol}`)} className="w-full flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-[var(--hover)] transition-colors text-left">
                    <span className={`w-4 text-sm num font-semibold ${i < 3 ? 'text-accent' : 'text-muted2'}`}>{i + 1}</span>
                    <CoinIcon code={t.base} size={22} />
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-medium truncate">{shortSymbol(t.symbol)}</div>
                      <div className="text-xs text-muted num">{formatPrice(t.last, pair?.price_precision)}</div>
                    </div>
                    {rankTab === 'volume' ? (
                      <span className="text-sm num text-muted">${formatCompact(t.volQuote24h)}</span>
                    ) : (
                      <span className={`text-sm num font-medium ${t.changePct24h >= 0 ? 'text-up' : 'text-down'}`}>{formatPct(t.changePct24h)}</span>
                    )}
                  </button>
                );
              })
            )}
          </div>
          <div className="px-4 py-3 border-t border-line text-xs text-muted leading-relaxed">
            行情数据来自公开市场接口，仅用于模拟交易参考，不构成投资建议。
          </div>
        </aside>
      </div>
    </div>
  );
}
