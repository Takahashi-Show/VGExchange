'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Flame, Search, Timer, TrendingUp, Zap } from 'lucide-react';
import CoinIcon from '@/components/ui/CoinIcon';
import Sparkline from '@/components/ui/Sparkline';
import { EmptyState, Skeleton, TableSkeleton } from '@/components/ui/Bits';
import { useMarketStore } from '@/lib/store/market';
import { formatCompact, formatCountdown, formatPct, formatPrice } from '@/lib/format';

export default function FuturesPage() {
  const router = useRouter();
  const tickers = useMarketStore((s) => s.tickers);
  const pairs = useMarketStore((s) => s.pairs);
  const currencies = useMarketStore((s) => s.currencies);
  const config = useMarketStore((s) => s.config);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<'volume' | 'change' | 'funding' | 'symbol'>('volume');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [nowTs, setNowTs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = pairs
      .filter((p) => p.enabled && p.futures_enabled)
      .map((p) => ({ pair: p, ticker: tickers[p.symbol] }))
      .filter((x) => x.ticker)
      .filter(({ pair }) => !q || pair.symbol.toLowerCase().includes(q) || (currencies.find((c) => c.code === pair.base)?.name || '').toLowerCase().includes(q));
    const dir = sortDir === 'desc' ? -1 : 1;
    list.sort((a, b) => {
      const ta = a.ticker!;
      const tb = b.ticker!;
      if (sortKey === 'change') return (ta.changePct24h - tb.changePct24h) * dir;
      if (sortKey === 'funding') return ((ta.fundingRate || 0) - (tb.fundingRate || 0)) * dir;
      if (sortKey === 'symbol') return a.pair.symbol.localeCompare(b.pair.symbol) * dir;
      return ((ta.volQuote24h || 0) - (tb.volQuote24h || 0)) * dir;
    });
    return list;
  }, [pairs, tickers, currencies, search, sortKey, sortDir]);

  const stats = useMemo(() => {
    const all = pairs.filter((p) => p.futures_enabled).map((p) => tickers[p.symbol]).filter(Boolean);
    const vol = all.reduce((s, t) => s + (t!.volQuote24h || 0), 0);
    const avgFunding = all.length ? all.reduce((s, t) => s + (t!.fundingRate || 0), 0) / all.length : 0;
    const maxLev = pairs.filter((p) => p.futures_enabled).reduce((m, p) => Math.max(m, p.max_leverage), 0);
    return { vol, avgFunding, maxLev, count: all.length };
  }, [pairs, tickers]);

  const loading = pairs.length === 0 || Object.keys(tickers).length === 0;

  const changeSort = (k: typeof sortKey) => {
    if (sortKey === k) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    else { setSortKey(k); setSortDir('desc'); }
  };

  const SortIcon = ({ k }: { k: typeof sortKey }) => (sortKey === k ? (sortDir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : <ArrowUpDown size={12} className="opacity-50" />);

  return (
    <div className="max-w-[1680px] mx-auto px-3 sm:px-5 py-5">
      {/* hero */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-panel p-5 sm:p-7 mb-5">
        <div className="absolute -right-20 -top-28 w-[420px] h-[420px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(252,213,53,0.14) 0%, transparent 65%)' }} />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full border border-accent/30 bg-accent/10 text-accent text-xs mb-3">
              <Zap size={12} /> 永续合约 · Perpetual Futures
            </div>
            <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight">合约交易，做多或做空均可获利</h1>
            <p className="text-md text-muted mt-2 max-w-[620px] leading-relaxed">
              最高 {config?.max_leverage || 20}x 杠杆，支持逐仓 / 全仓、市价与限价开平仓、止盈止损、资金费率结算与自动强平。价格严格锚定真实公开市场，所有盈亏均为虚拟记账。
            </p>
            <div className="flex flex-wrap gap-2.5 mt-5">
              <button className="btn btn-primary" onClick={() => router.push('/trade/BTC-USDT?mode=futures')}>
                交易 BTC 永续 <ChevronRight size={15} />
              </button>
              <button className="btn btn-outline" onClick={() => router.push('/trade/ETH-USDT?mode=futures')}>交易 ETH 永续</button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 lg:w-[520px] shrink-0">
            {[
              { label: '24h 合约成交额', value: `$${formatCompact(stats.vol)}`, icon: TrendingUp, color: 'text-accent' },
              { label: '可交易合约', value: `${stats.count} 个`, icon: Flame, color: 'text-up' },
              { label: '最高杠杆', value: `${stats.maxLev || 20}x`, icon: Zap, color: 'text-info' },
              { label: '平均资金费率', value: `${(stats.avgFunding * 100).toFixed(4)}%`, icon: Timer, color: stats.avgFunding >= 0 ? 'text-up' : 'text-down' },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-panel2/80 border border-line p-3.5">
                <s.icon size={16} className={s.color} />
                <div className="text-lg font-bold num mt-2">{s.value}</div>
                <div className="text-xs text-muted mt-0.5">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="panel overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-line">
          <div className="flex items-center gap-4">
            <h2 className="text-lg font-semibold">永续合约行情</h2>
            <span className="text-xs text-muted hidden sm:inline">资金费每 {config?.funding_interval_hours || 8} 小时结算一次 · 标记价格 ≈ 现货最新价</span>
          </div>
          <div className="relative w-full sm:w-[260px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} className="input h-9 pl-9 text-sm" placeholder="搜索合约交易对" />
          </div>
        </div>
        {loading ? (
          <TableSkeleton rows={8} cols={8} />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Search size={34} />} title="没有找到匹配的合约" description="请尝试更换搜索关键词。" />
        ) : (
          <div className="overflow-x-auto scroll-thin">
            <table className="table-vg min-w-[1050px]">
              <thead>
                <tr>
                  <th>
                    <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => changeSort('symbol')}>合约交易对 <SortIcon k="symbol" /></button>
                  </th>
                  <th className="text-right">标记价格</th>
                  <th className="text-right">最新价格</th>
                  <th className="text-right">
                    <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => changeSort('change')}>24h 涨跌幅 <SortIcon k="change" /></button>
                  </th>
                  <th className="text-right">24h 最高 / 最低</th>
                  <th className="text-right">
                    <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => changeSort('volume')}>24h 成交额 <SortIcon k="volume" /></button>
                  </th>
                  <th className="text-right">
                    <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => changeSort('funding')}>资金费率 / 倒计时 <SortIcon k="funding" /></button>
                  </th>
                  <th className="text-right">最高杠杆</th>
                  <th className="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ pair, ticker }) => {
                  const t = ticker!;
                  const up = t.changePct24h >= 0;
                  const fr = t.fundingRate ?? 0.0001;
                  return (
                    <tr key={pair.symbol} className="cursor-pointer" onClick={() => router.push(`/trade/${pair.symbol}?mode=futures`)}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <CoinIcon code={pair.base} size={26} />
                          <div>
                            <div className="font-semibold text-md">{pair.base}<span className="text-muted font-normal">/{pair.quote}</span> <span className="text-xs text-muted2 font-normal">永续</span></div>
                            <div className="text-xs text-muted">{currencies.find((c) => c.code === pair.base)?.name || pair.base}</div>
                          </div>
                        </div>
                      </td>
                      <td className="text-right num text-md">{formatPrice(t.markPrice || t.last, pair.price_precision)}</td>
                      <td className={`text-right num text-md font-medium ${up ? 'text-up' : 'text-down'}`}>{formatPrice(t.last, pair.price_precision)}</td>
                      <td className="text-right">
                        <span className={`inline-block min-w-[76px] text-center rounded px-1.5 py-0.5 num text-base font-medium ${up ? 'text-up bg-up-soft' : 'text-down bg-down-soft'}`}>{formatPct(t.changePct24h)}</span>
                      </td>
                      <td className="text-right num text-sm">
                        <div>{formatPrice(t.high24h, pair.price_precision)}</div>
                        <div className="text-muted mt-0.5">{formatPrice(t.low24h, pair.price_precision)}</div>
                      </td>
                      <td className="text-right num">${formatCompact(t.volQuote24h)}</td>
                      <td className="text-right num text-sm">
                        <div className={fr >= 0 ? 'text-up' : 'text-down'}>{fr >= 0 ? '+' : ''}{(fr * 100).toFixed(4)}%</div>
                        <div className="text-muted text-xs mt-0.5">{formatCountdown(t.nextFundingTime)}</div>
                      </td>
                      <td className="text-right"><span className="chip text-accent border-accent/25">{Math.min(pair.max_leverage, config?.max_leverage || 20)}x</span></td>
                      <td className="text-right">
                        <button className="btn btn-primary btn-sm h-7 px-3 text-xs" onClick={(e) => { e.stopPropagation(); router.push(`/trade/${pair.symbol}?mode=futures`); }}>交易</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-5">
        {[
          { title: '双向交易', desc: '看涨开多、看跌开空。永续合约没有到期日，可自由选择平仓时机。' },
          { title: '保证金与强平', desc: '逐仓模式仅以仓位保证金承担风险；全仓模式以合约账户全部可用权益维持保证金。' },
          { title: '资金费率机制', desc: '每个资金费周期按持仓名义价值与资金费率在多空之间划转，费率跟随真实永续市场。' },
        ].map((c) => (
          <div key={c.title} className="panel p-4">
            <div className="text-md font-semibold mb-1.5">{c.title}</div>
            <div className="text-sm text-muted leading-relaxed">{c.desc}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
