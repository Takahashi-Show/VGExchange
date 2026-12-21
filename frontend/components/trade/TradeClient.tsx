'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { ChevronDown, Search, Star, TrendingUp } from 'lucide-react';
import Modal from '../ui/Modal';
import CoinIcon, { CoinPairIcon } from '../ui/CoinIcon';
import { EmptyState, Skeleton } from '../ui/Bits';
import KlineChart from './KlineChart';
import OrderBook from './OrderBook';
import RecentTrades from './RecentTrades';
import DepthChart from './DepthChart';
import OrderPanel from './OrderPanel';
import TradeWatchlist from './TradeWatchlist';
import BottomTabs from './BottomTabs';
import { api, ApiError } from '@/lib/api';
import { useMarketStore, defaultPair } from '@/lib/store/market';
import { useAuthStore } from '@/lib/store/auth';
import { toast } from '@/lib/store/toast';
import { useDepth, usePublicTrades } from '@/lib/hooks/useMarketFeeds';
import {
  MARKET_TYPE_LABEL, formatCompact, formatCountdown, formatPct, formatPrice, shortSymbol,
} from '@/lib/format';
import type { MarketType, Order, Overview, PositionView, Trade } from '@/lib/types';

const KIND_LABEL: Record<string, string> = { main: '主流', layer1: '公链', meme: 'Meme', stable: '稳定币', defi: 'DeFi' };

export default function TradeClient({ symbol, initialMode = 'spot' }: { symbol: string; initialMode?: MarketType }) {
  const router = useRouter();
  const pairs = useMarketStore((s) => s.pairs);
  const tickers = useMarketStore((s) => s.tickers);
  const currencies = useMarketStore((s) => s.currencies);
  const status = useMarketStore((s) => s.status);
  const wsStatus = useMarketStore((s) => s.wsStatus);
  const user = useAuthStore((s) => s.user);
  const userId = user?.id;

  const [marketType, setMarketType] = useState<MarketType>(initialMode);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [ordersOpen, setOrdersOpen] = useState<Order[]>([]);
  const [ordersHistory, setOrdersHistory] = useState<Order[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [positions, setPositions] = useState<PositionView[]>([]);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [onlyCurrent, setOnlyCurrent] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [bookTab, setBookTab] = useState<'book' | 'trades' | 'depth'>('book');
  const [nowTs, setNowTs] = useState(Date.now());

  useEffect(() => {
    setMarketType(initialMode);
  }, [initialMode]);

  useEffect(() => {
    const t = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const pair = useMemo(() => pairs.find((p) => p.symbol === symbol) || defaultPair(symbol), [pairs, symbol]);
  const ticker = tickers[symbol];
  const pairKnown = pairs.length === 0 || pairs.some((p) => p.symbol === symbol);
  const depth = useDepth(symbol, 20);
  const { trades: publicTrades } = usePublicTrades(symbol, 40);

  useEffect(() => {
    document.title = `${shortSymbol(symbol)} 实时价格与交易 | VirtualGold Exchange`;
  }, [symbol]);

  // watchlist
  useEffect(() => {
    if (!userId) {
      setWatchlist([]);
      return;
    }
    api<{ symbols: string[] }>('/account/watchlist')
      .then((res) => setWatchlist(res.symbols || []))
      .catch(() => undefined);
  }, [userId]);

  const toggleWatch = async (sym: string) => {
    if (!userId) {
      toast.info('请先登录', '登录后即可管理自选列表');
      router.push('/login');
      return;
    }
    const exists = watchlist.includes(sym);
    setWatchlist((prev) => (exists ? prev.filter((s) => s !== sym) : [...prev, sym]));
    try {
      if (exists) await api(`/account/watchlist/${sym}`, { method: 'DELETE' });
      else await api('/account/watchlist', { method: 'POST', body: { symbol: sym } });
      toast.success(exists ? '已从自选移除' : '已加入自选', shortSymbol(sym));
    } catch (e) {
      setWatchlist((prev) => (exists ? [...prev, sym] : prev.filter((s) => s !== sym)));
      toast.error('操作失败', e instanceof ApiError ? e.message : '请稍后重试');
    }
  };

  const refreshOverview = useCallback(async () => {
    const uid = useAuthStore.getState().user?.id;
    if (!uid) {
      setOverview(null);
      return;
    }
    try {
      const ov = await api<Overview>('/trade/overview');
      setOverview(ov);
    } catch {
      /* silent polling failure */
    }
  }, []);

  const refreshOrders = useCallback(async () => {
    const uid = useAuthStore.getState().user?.id;
    if (!uid) {
      setOrdersOpen([]);
      setOrdersHistory([]);
      setTrades([]);
      setPositions([]);
      setOrdersLoaded(true);
      return;
    }
    try {
      const [oo, oh, tr, pos] = await Promise.all([
        api<{ orders: Order[] }>('/trade/orders?scope=open&limit=100'),
        api<{ orders: Order[] }>('/trade/orders?scope=history&limit=100'),
        api<{ trades: Trade[] }>('/trade/trades?limit=100'),
        api<{ positions: PositionView[] }>('/trade/positions?status=open'),
      ]);
      setOrdersOpen(oo.orders || []);
      setOrdersHistory(oh.orders || []);
      setTrades(tr.trades || []);
      setPositions(pos.positions || []);
    } catch {
      /* silent polling failure */
    } finally {
      setOrdersLoaded(true);
    }
  }, []);

  useEffect(() => {
    setOrdersLoaded(false);
    refreshOverview();
    refreshOrders();
    if (!userId) return;
    const timer = setInterval(() => {
      refreshOverview();
      refreshOrders();
    }, 5000);
    return () => clearInterval(timer);
  }, [userId, refreshOverview, refreshOrders]);

  const onDone = useCallback(() => {
    refreshOverview();
    refreshOrders();
  }, [refreshOverview, refreshOrders]);

  const onGoLogin = () => router.push('/login');

  const pickerPairs = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return pairs
      .filter((p) => p.enabled)
      .filter((p) => !q || p.symbol.toLowerCase().includes(q) || (currencies.find((c) => c.code === p.base)?.name || '').toLowerCase().includes(q));
  }, [pairs, pickerQuery, currencies]);

  if (pairs.length > 0 && !pairKnown) {
    return (
      <div className="max-w-[800px] mx-auto py-20 px-4">
        <EmptyState
          icon={<Search size={40} />}
          title="交易对不存在"
          description={`未找到交易对 ${symbol}，它可能已下线或名称有误。`}
          action={<button className="btn btn-primary" onClick={() => router.push('/markets')}>返回行情页</button>}
        />
      </div>
    );
  }

  const up = (ticker?.changePct24h ?? 0) >= 0;
  const starred = watchlist.includes(symbol);
  const live = wsStatus === 'live' && !status.degraded && status.source !== 'simulated';
  const name = currencies.find((c) => c.code === pair.base)?.name || pair.base;

  return (
    <div className="flex flex-col md:h-[calc(100vh-148px)] md:min-h-[720px] md:overflow-hidden xl:min-h-[760px]">
      {/* pair info bar */}
      <div className="h-[62px] shrink-0 border-b border-line bg-panel flex items-center gap-3 lg:gap-5 px-3 lg:px-4 overflow-x-auto no-scrollbar">
        <button onClick={() => { setPickerOpen(true); setPickerQuery(''); }} className="flex items-center gap-2.5 shrink-0 h-10 px-2 -ml-2 rounded-lg hover:bg-[var(--hover)] transition-colors">
          <CoinPairIcon symbol={symbol} size={28} />
          <div className="text-left">
            <div className="flex items-center gap-1.5">
              <span className="text-[17px] font-bold tracking-tight leading-5">{pair.base}<span className="text-muted font-medium">/{pair.quote}</span></span>
              <ChevronDown size={14} className="text-muted" />
            </div>
            <div className="text-2xs text-muted leading-4 mt-0.5 flex items-center gap-1.5">
              <span>{name}</span>
              <span className="px-1 rounded bg-panel3 text-muted2">{KIND_LABEL[pair.kind] || pair.kind}</span>
            </div>
          </div>
        </button>
        <button onClick={() => toggleWatch(symbol)} className={`shrink-0 w-7 h-7 flex items-center justify-center rounded hover:bg-[var(--hover)] ${starred ? 'text-accent' : 'text-muted2 hover:text-muted'}`} title="加入 / 移出自选">
          <Star size={16} fill={starred ? 'currentColor' : 'none'} />
        </button>

        <div className="shrink-0 min-w-[118px]">
          {ticker ? (
            <div className={`text-[22px] font-bold num leading-7 tracking-tight ${up ? 'text-up' : 'text-down'}`}>{formatPrice(ticker.last, pair.price_precision)}</div>
          ) : (
            <Skeleton className="h-7 w-28" />
          )}
          <div className="text-2xs text-muted leading-4 mt-0.5">≈ ${formatPrice(ticker?.last || 0, pair.price_precision)}</div>
        </div>

        <div className="shrink-0">
          <div className="text-2xs text-muted leading-4">24h 涨跌幅</div>
          <div className={`text-md font-semibold num leading-6 mt-0.5 ${up ? 'text-up' : 'text-down'}`}>{ticker ? formatPct(ticker.changePct24h) : '--'}</div>
        </div>

        {[
          { label: '24h 最高价', value: ticker ? formatPrice(ticker.high24h, pair.price_precision) : '--' },
          { label: '24h 最低价', value: ticker ? formatPrice(ticker.low24h, pair.price_precision) : '--' },
          { label: `24h 成交量 (${pair.base})`, value: ticker ? formatCompact(ticker.vol24h) : '--' },
          { label: `24h 成交额 (${pair.quote})`, value: ticker ? `$${formatCompact(ticker.volQuote24h)}` : '--' },
        ].map((s) => (
          <div key={s.label} className="shrink-0 hidden md:block">
            <div className="text-2xs text-muted leading-4 whitespace-nowrap">{s.label}</div>
            <div className="text-sm num text-ink leading-6 mt-0.5">{s.value}</div>
          </div>
        ))}

        {pair.futures_enabled && (
          <div className="shrink-0 hidden lg:block">
            <div className="text-2xs text-muted leading-4">资金费率 / 倒计时</div>
            <div className="text-sm num leading-6 mt-0.5">
              <span className={(ticker?.fundingRate ?? 0) >= 0 ? 'text-up' : 'text-down'}>
                {ticker ? `${(ticker.fundingRate * 100).toFixed(4)}%` : '--'}
              </span>
              <span className="text-muted ml-1.5">{ticker ? formatCountdown(ticker.nextFundingTime) : '--:--:--'}</span>
            </div>
          </div>
        )}

        <div className="flex-1" />
        <div className={`shrink-0 hidden sm:flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-xs ${live ? 'border-up/25 bg-up-soft text-up' : 'border-accent/25 bg-accent/10 text-accent'}`} title={status.message}>
          <span className={`w-1.5 h-1.5 rounded-full ${live ? 'bg-up animate-pulse' : 'bg-accent'}`} />
          {live ? '实时行情' : status.source === 'simulated' ? '模拟兜底' : '重连中'}
        </div>
      </div>

      {/* degraded banner */}
      {status.degraded && (
        <div className="px-4 py-1.5 bg-accent/10 border-b border-accent/20 text-xs text-accent shrink-0">
          {status.message} · 行情数据可能存在延迟
        </div>
      )}

      {/* main workspace */}
      <div className="trade-layout flex-1 min-h-0">
        <TradeWatchlist symbol={symbol} watchlist={watchlist} onToggle={toggleWatch} user={user} />

        <div className="tl-chart">
          <KlineChart symbol={symbol} pair={pair} ticker={ticker} />
        </div>

        <div className="tl-book">
          <div className="xl:hidden h-9 shrink-0 flex items-center gap-1 px-3 border-b border-line">
            {([
              { key: 'book', label: '盘口' },
              { key: 'trades', label: '最新成交' },
              { key: 'depth', label: '深度图' },
            ] as const).map((t) => (
              <button
                key={t.key}
                onClick={() => setBookTab(t.key)}
                className={`h-7 px-2.5 rounded text-sm transition-colors ${bookTab === t.key ? 'bg-panel3 text-ink font-medium' : 'text-muted hover:text-ink'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0 flex">
            <div className={clsx('min-h-0 min-w-0 xl:flex-none xl:w-[248px]', bookTab === 'book' ? 'flex flex-1' : 'hidden xl:flex')}>
              <OrderBook depth={depth} pair={pair} ticker={ticker} />
            </div>
            <div className={clsx('min-h-0 min-w-0 xl:flex-1', bookTab === 'trades' ? 'flex flex-1' : 'hidden xl:flex')}>
              <RecentTrades trades={publicTrades} pair={pair} />
            </div>
            <div className={clsx('min-h-0 min-w-0 xl:flex-1', bookTab === 'depth' ? 'flex flex-1' : 'hidden xl:flex')}>
              <DepthChart depth={depth} pair={pair} ticker={ticker} />
            </div>
          </div>
        </div>

        <div className="tl-order">
          <OrderPanel
            symbol={symbol}
            pair={pair}
            ticker={ticker}
            marketType={marketType}
            setMarketType={setMarketType}
            overview={overview}
            user={user}
            onDone={onDone}
          />
        </div>

        <div className="tl-tabs">
          <BottomTabs
            symbol={symbol}
            user={user}
            pairs={pairs}
            ordersOpen={ordersOpen}
            ordersHistory={ordersHistory}
            trades={trades}
            positions={positions}
            loaded={ordersLoaded}
            onlyCurrent={onlyCurrent}
            setOnlyCurrent={setOnlyCurrent}
            onRefresh={onDone}
            onGoLogin={onGoLogin}
          />
        </div>
      </div>

      {/* pair picker */}
      <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title="选择交易对" subtitle="搜索并切换到其他币种的交易页面" width={540}>
        <div className="relative mb-3">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
          <input autoFocus value={pickerQuery} onChange={(e) => setPickerQuery(e.target.value)} placeholder="搜索币种，如 BTC、ETH、PEPE" className="input h-10 pl-9" />
        </div>
        <div className="max-h-[420px] overflow-y-auto scroll-thin -mx-2">
          {pickerPairs.length === 0 ? (
            <EmptyState title="没有找到匹配的交易对" description="请尝试其他关键词" className="py-8" />
          ) : (
            pickerPairs.map((p) => {
              const t = tickers[p.symbol];
              const isUp = (t?.changePct24h ?? 0) >= 0;
              return (
                <button
                  key={p.symbol}
                  onClick={() => { setPickerOpen(false); router.push(`/trade/${p.symbol}${marketType !== 'spot' ? `?mode=${marketType}` : ''}`); }}
                  className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-lg transition-colors ${p.symbol === symbol ? 'bg-panel3' : 'hover:bg-[var(--hover)]'}`}
                >
                  <CoinIcon code={p.base} size={26} />
                  <div className="text-left flex-1 min-w-0">
                    <div className="text-base font-medium">{p.base}<span className="text-muted font-normal">/{p.quote}</span></div>
                    <div className="text-xs text-muted truncate">{currencies.find((c) => c.code === p.base)?.name || p.base} · {KIND_LABEL[p.kind] || p.kind}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-base num">{t ? formatPrice(t.last, p.price_precision) : '--'}</div>
                    <div className={`text-xs num ${isUp ? 'text-up' : 'text-down'}`}>{t ? formatPct(t.changePct24h) : '--'}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </Modal>
    </div>
  );
}
