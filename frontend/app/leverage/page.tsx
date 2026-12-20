'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Calculator, ChevronRight, Coins, Info, Search, ShieldAlert, TrendingUp } from 'lucide-react';
import CoinIcon from '@/components/ui/CoinIcon';
import { EmptyState, TableSkeleton } from '@/components/ui/Bits';
import { useMarketStore, FALLBACK_CONFIG } from '@/lib/store/market';
import { formatCompact, formatNumber, formatPct, formatPrice, formatQty, shortSymbol } from '@/lib/format';

export default function LeveragePage() {
  const router = useRouter();
  const tickers = useMarketStore((s) => s.tickers);
  const pairs = useMarketStore((s) => s.pairs);
  const config = useMarketStore((s) => s.config) || FALLBACK_CONFIG;
  const [search, setSearch] = useState('');
  const [calcSymbol, setCalcSymbol] = useState('BTC-USDT');
  const [direction, setDirection] = useState<'long' | 'short'>('long');
  const [margin, setMargin] = useState('1000');
  const [leverage, setLeverage] = useState(5);

  const levPairs = useMemo(() => pairs.filter((p) => p.enabled && p.leverage_enabled), [pairs]);
  useEffect(() => {
    if (levPairs.length && !levPairs.some((p) => p.symbol === calcSymbol)) setCalcSymbol(levPairs[0].symbol);
  }, [levPairs, calcSymbol]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return levPairs
      .map((p) => ({ pair: p, ticker: tickers[p.symbol] }))
      .filter((x) => x.ticker)
      .filter(({ pair }) => !q || pair.symbol.toLowerCase().includes(q))
      .sort((a, b) => (b.ticker!.volQuote24h || 0) - (a.ticker!.volQuote24h || 0));
  }, [levPairs, tickers, search]);

  const totalVol = useMemo(() => rows.reduce((s, r) => s + (r.ticker?.volQuote24h || 0), 0), [rows]);

  const calcPair = levPairs.find((p) => p.symbol === calcSymbol) || levPairs[0];
  const calcTicker = calcPair ? tickers[calcPair.symbol] : undefined;
  const price = calcTicker?.last || 0;
  const marginNum = Math.max(0, parseFloat(margin) || 0);
  const lev = Math.max(1, Math.min(leverage, calcPair ? Math.min(calcPair.max_leverage, config.max_leverage_spot) : 10));
  const position = marginNum * lev;
  const qty = price > 0 ? position / price : 0;
  const borrow = Math.max(0, position - marginNum);
  const fee = position * (calcPair?.taker_fee || config.taker_fee);
  const mmr = config.maintenance_margin_rate;
  const liq = price > 0 ? (direction === 'long' ? price * (1 - 1 / lev + mmr) : price * (1 + 1 / lev - mmr)) : 0;
  const liqDist = price > 0 ? Math.abs(price - liq) / price * 100 : 0;
  const loading = pairs.length === 0 || Object.keys(tickers).length === 0;
  const maxLevAllowed = calcPair ? Math.min(calcPair.max_leverage, config.max_leverage_spot) : 10;

  return (
    <div className="max-w-[1680px] mx-auto px-3 sm:px-5 py-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full border border-info/30 bg-info/10 text-info text-xs mb-2.5">
            <Coins size={12} /> 杠杆交易 · Margin Trading
          </div>
          <h1 className="text-[28px] font-bold tracking-tight">借币加杠杆，放大您的交易策略</h1>
          <p className="text-md text-muted mt-1.5 max-w-[680px] leading-relaxed">
            支持 2x / 3x / 5x / 10x 杠杆与逐仓、全仓模式。借入计价货币放大仓位，盈利放大同时亏损与强平风险同步放大，请谨慎使用。
          </p>
        </div>
        <div className="flex gap-3">
          <div className="panel px-4 py-3"><div className="text-xs text-muted">支持杠杆交易对</div><div className="text-xl font-bold num mt-1">{levPairs.length} <span className="text-sm font-normal text-muted">个</span></div></div>
          <div className="panel px-4 py-3"><div className="text-xs text-muted">24h 成交额</div><div className="text-xl font-bold num mt-1">${formatCompact(totalVol)}</div></div>
          <div className="panel px-4 py-3 hidden sm:block"><div className="text-xs text-muted">最高杠杆</div><div className="text-xl font-bold num mt-1 text-accent">{Math.min(config.max_leverage_spot, 10)}x</div></div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-4 items-start">
        {/* market table */}
        <div className="panel overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-line">
            <h2 className="text-lg font-semibold">杠杆交易市场</h2>
            <div className="relative w-full sm:w-[240px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} className="input h-9 pl-9 text-sm" placeholder="搜索交易对" />
            </div>
          </div>
          {loading ? (
            <TableSkeleton rows={8} cols={6} />
          ) : rows.length === 0 ? (
            <EmptyState icon={<Search size={34} />} title="没有找到匹配的交易对" description="请尝试其他关键词。" />
          ) : (
            <div className="overflow-x-auto scroll-thin">
              <table className="table-vg min-w-[760px]">
                <thead>
                  <tr>
                    <th>交易对</th><th className="text-right">最新价</th><th className="text-right">24h 涨跌幅</th><th className="text-right">24h 成交额</th><th className="text-right">可借杠杆</th><th className="text-right">维持保证金率</th><th className="text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ pair, ticker }) => {
                    const t = ticker!;
                    const up = t.changePct24h >= 0;
                    return (
                      <tr key={pair.symbol} className="cursor-pointer" onClick={() => router.push(`/trade/${pair.symbol}?mode=leverage`)}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <CoinIcon code={pair.base} size={26} />
                            <div>
                              <div className="font-semibold text-md">{shortSymbol(pair.symbol)}</div>
                              <div className="text-xs text-muted">借入 {pair.quote} 做多 / 借币做空</div>
                            </div>
                          </div>
                        </td>
                        <td className="text-right num font-medium">{formatPrice(t.last, pair.price_precision)}</td>
                        <td className="text-right"><span className={`num font-medium ${up ? 'text-up' : 'text-down'}`}>{formatPct(t.changePct24h)}</span></td>
                        <td className="text-right num">${formatCompact(t.volQuote24h)}</td>
                        <td className="text-right"><span className="chip text-accent border-accent/25">最高 {Math.min(pair.max_leverage, config.max_leverage_spot)}x</span></td>
                        <td className="text-right num text-muted">{(mmr * 100).toFixed(2)}%</td>
                        <td className="text-right">
                          <button className="btn btn-outline btn-sm h-7 px-3 text-xs" onClick={(e) => { e.stopPropagation(); router.push(`/trade/${pair.symbol}?mode=leverage`); }}>杠杆交易</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* calculator */}
        <div className="panel p-4 xl:sticky xl:top-[102px]">
          <div className="flex items-center gap-2 mb-4">
            <span className="w-8 h-8 rounded-lg bg-accent/15 border border-accent/25 text-accent flex items-center justify-center"><Calculator size={16} /></span>
            <div>
              <div className="text-md font-semibold">杠杆模拟计算器</div>
              <div className="text-xs text-muted">开仓前预估仓位、借币与强平价</div>
            </div>
          </div>
          <div className="space-y-3">
            <div>
              <label className="label">选择交易对</label>
              <select value={calcSymbol} onChange={(e) => setCalcSymbol(e.target.value)} className="input h-9">
                {levPairs.map((p) => <option key={p.symbol} value={p.symbol}>{shortSymbol(p.symbol)} · 最高 {Math.min(p.max_leverage, config.max_leverage_spot)}x</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(['long', 'short'] as const).map((d) => (
                <button key={d} onClick={() => setDirection(d)} className={`h-9 rounded-md text-md font-semibold transition-colors ${direction === d ? (d === 'long' ? 'bg-up-soft text-up' : 'bg-down-soft text-down') : 'bg-panel2 text-muted hover:text-ink'}`}>
                  {d === 'long' ? '做多（看涨）' : '做空（看跌）'}
                </button>
              ))}
            </div>
            <div>
              <label className="label">投入保证金 (USDT)</label>
              <input value={margin} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setMargin(e.target.value)} inputMode="decimal" className="input h-9 num" placeholder="请输入保证金" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5"><span className="text-sm text-muted">杠杆倍数</span><span className="text-sm text-accent font-semibold num">{lev}x</span></div>
              <div className="grid grid-cols-4 gap-1.5">
                {[2, 3, 5, 10].filter((x) => x <= maxLevAllowed).map((x) => (
                  <button key={x} onClick={() => setLeverage(x)} className={`h-8 rounded text-sm num transition-colors ${lev === x ? 'bg-accent text-accent-ink font-semibold' : 'bg-panel2 border border-line text-muted hover:text-ink'}`}>{x}x</button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-4 rounded-lg bg-panel2 border border-line p-3 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted">当前标记价格</span><span className="num">{price > 0 ? formatPrice(price, calcPair?.price_precision) : '--'} USDT</span></div>
            <div className="flex justify-between"><span className="text-muted">仓位价值</span><span className="num font-medium">{formatNumber(position, 2)} USDT</span></div>
            <div className="flex justify-between"><span className="text-muted">借币金额</span><span className="num">{formatNumber(borrow, 2)} USDT</span></div>
            <div className="flex justify-between"><span className="text-muted">可买/卖数量</span><span className="num">{formatQty(qty, calcPair?.qty_precision)} {calcPair?.base}</span></div>
            <div className="flex justify-between"><span className="text-muted">开仓手续费 (约)</span><span className="num">{formatNumber(fee, 4)} USDT</span></div>
            <div className="flex justify-between pt-2 border-t border-line">
              <span className="text-muted">预估强平价</span>
              <span className="num text-accent font-medium">{price > 0 ? formatPrice(liq, calcPair?.price_precision) : '--'} <span className="text-muted font-normal">(距开仓价 {formatPct(liqDist, 2, false)})</span></span>
            </div>
          </div>
          <button className="btn btn-primary w-full mt-4" disabled={!calcPair} onClick={() => calcPair && router.push(`/trade/${calcPair.symbol}?mode=leverage`)}>
            前往交易 {calcPair ? shortSymbol(calcPair.symbol) : ''} <ChevronRight size={15} />
          </button>
          <div className="mt-3 flex gap-2 text-xs text-muted2 leading-relaxed">
            <ShieldAlert size={14} className="shrink-0 mt-0.5 text-accent" />
            以上为估算值，实际强平价会随保证金追加、资金费与账户权益变化而调整。
          </div>
        </div>
      </div>

      {/* rules */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-5">
        <div className="panel p-4">
          <div className="flex items-center gap-2 text-md font-semibold mb-2"><TrendingUp size={16} className="text-up" /> 杠杆如何运作</div>
          <p className="text-sm text-muted leading-relaxed">以保证金作为本金，按所选倍数借入资金建立仓位。例如 1,000 USDT 使用 5x 杠杆可建立 5,000 USDT 仓位，其中 4,000 USDT 为借币。盈利与亏损均按 5,000 USDT 仓位计算。</p>
        </div>
        <div className="panel p-4">
          <div className="flex items-center gap-2 text-md font-semibold mb-2"><ShieldAlert size={16} className="text-down" /> 强平机制</div>
          <p className="text-sm text-muted leading-relaxed">当保证金 + 未实现盈亏 ≤ 维持保证金（仓位价值 × 维持保证金率）或标记价格触及强平价时，系统会自动市价平仓，扣除保证金并记录强平流水。逐仓仅影响该仓位保证金。</p>
        </div>
        <div className="panel p-4">
          <div className="flex items-center gap-2 text-md font-semibold mb-2"><Info size={16} className="text-info" /> 还币与追加保证金</div>
          <p className="text-sm text-muted leading-relaxed">盈利后可随时“还币平仓”归还借币并释放保证金；行情不利时可从现货账户追加保证金，降低实际杠杆并推远强平价，降低强平风险。</p>
        </div>
      </div>
    </div>
  );
}
