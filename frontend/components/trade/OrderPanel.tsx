'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ChevronDown, Info, Loader2, ShieldAlert } from 'lucide-react';
import Modal from '../ui/Modal';
import CoinIcon from '../ui/CoinIcon';
import { api, ApiError } from '@/lib/api';
import { usePrefsStore } from '@/lib/store/prefs';
import { FALLBACK_CONFIG, useMarketStore } from '@/lib/store/market';
import { toast } from '@/lib/store/toast';
import {
  formatCountdown, formatNumber, formatPrice, formatQty, formatUSDT, shortSymbol,
} from '@/lib/format';
import type { MarginMode, MarketType, Order, Overview, Pair, Ticker, User } from '@/lib/types';

interface Props {
  symbol: string;
  pair: Pair;
  ticker?: Ticker;
  marketType: MarketType;
  setMarketType: (m: MarketType) => void;
  overview: Overview | null;
  user: User | null;
  onDone: () => void;
}

const SANITIZE = /^\d*\.?\d*$/;

export default function OrderPanel({ symbol, pair, ticker, marketType, setMarketType, overview, user, onDone }: Props) {
  const router = useRouter();
  const prefs = usePrefsStore((s) => s.prefs);
  const config = useMarketStore((s) => s.config) || FALLBACK_CONFIG;

  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [orderType, setOrderType] = useState<'limit' | 'market'>(prefs.default_order_type);
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('');
  const [leverage, setLeverage] = useState<number>(prefs.default_leverage || 10);
  const [marginMode, setMarginMode] = useState<MarginMode>('isolated');
  const [reduceOnly, setReduceOnly] = useState(false);
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const [pct, setPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [nowTs, setNowTs] = useState(Date.now());

  const overrideMax = Number(user?.fee_override?.max_leverage) || 99;
  const maxLev = useMemo(() => {
    if (marketType === 'futures') return Math.max(1, Math.min(pair.max_leverage, config.max_leverage, overrideMax));
    if (marketType === 'leverage') return Math.max(1, Math.min(pair.max_leverage, config.max_leverage_spot, overrideMax));
    return 1;
  }, [marketType, pair.max_leverage, config.max_leverage, config.max_leverage_spot, overrideMax]);

  // reset inputs when switching symbol or account mode
  useEffect(() => {
    setQty('');
    setPrice('');
    setTp('');
    setSl('');
    setPct(0);
    setReduceOnly(false);
    setConfirmOpen(false);
    setSide('buy');
  }, [symbol]);

  useEffect(() => {
    if (marketType === 'futures' && !pair.futures_enabled) {
      setMarketType('spot');
      return;
    }
    if (marketType === 'leverage' && !pair.leverage_enabled) {
      setMarketType('spot');
      return;
    }
    setQty('');
    setPct(0);
    setTp('');
    setSl('');
    setReduceOnly(false);
    setSide('buy');
    setConfirmOpen(false);
    const def = marketType === 'spot' ? 1 : Math.max(1, Math.min(prefs.default_leverage || 10, maxLev));
    setLeverage(def);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marketType, pair.futures_enabled, pair.leverage_enabled]);

  useEffect(() => {
    setLeverage((v) => Math.max(1, Math.min(v, maxLev)));
  }, [maxLev]);

  useEffect(() => {
    if (marketType !== 'futures') return;
    const t = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [marketType]);

  const last = ticker?.last || 0;
  const limitPrice = parseFloat(price) || 0;
  const effPrice = orderType === 'market' ? last : limitPrice > 0 ? limitPrice : last;
  const qtyNum = parseFloat(qty) || 0;

  const spotUSDT = overview?.accounts.spot.balances.find((b) => b.currency === 'USDT')?.available || 0;
  const baseAvail = overview?.accounts.spot.balances.find((b) => b.currency === pair.base)?.available || 0;
  const futuresAvail = overview?.accounts.futures.available ?? overview?.accounts.futures.balances.find((b) => b.currency === 'USDT')?.available ?? 0;
  const avail = marketType === 'spot' ? (side === 'buy' ? spotUSDT : baseAvail) : marketType === 'leverage' ? spotUSDT : futuresAvail;

  const feeRate = marketType === 'futures'
    ? (orderType === 'limit' ? config.futures_maker_fee : config.futures_taker_fee)
    : (orderType === 'limit' ? pair.maker_fee : pair.taker_fee);

  const roundDownQty = (v: number) => {
    if (!Number.isFinite(v) || v <= 0) return 0;
    const f = Math.pow(10, pair.qty_precision);
    return Math.floor(v * f + 1e-9) / f;
  };

  const maxQty = useMemo(() => {
    if (effPrice <= 0) return 0;
    if (marketType === 'spot') {
      if (side === 'sell') return roundDownQty(baseAvail);
      return roundDownQty(spotUSDT / (effPrice * (1 + feeRate)));
    }
    return roundDownQty((avail * leverage) / (effPrice * (1 + leverage * feeRate)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marketType, side, effPrice, spotUSDT, baseAvail, avail, leverage, feeRate, pair.qty_precision]);

  const notional = qtyNum * effPrice;
  const fee = notional * feeRate;
  const margin = marketType === 'spot' ? 0 : notional / Math.max(1, leverage);
  const borrow = marketType === 'leverage' ? Math.max(0, notional - margin) : 0;
  const mmr = config.maintenance_margin_rate;
  const liqPrice = marketType === 'spot' || effPrice <= 0 || leverage < 1
    ? 0
    : side === 'buy'
      ? effPrice * (1 - 1 / leverage + mmr)
      : effPrice * (1 + 1 / leverage - mmr);

  const applyPct = (p: number) => {
    const cp = Math.max(0, Math.min(100, p));
    setPct(cp);
    if (cp <= 0 || maxQty <= 0) {
      setQty('');
      return;
    }
    const raw = (maxQty * cp) / 100;
    const val = cp === 100 ? maxQty : roundDownQty(raw);
    setQty(val > 0 ? String(val) : '');
  };

  const handlePriceChange = (v: string) => {
    if (!SANITIZE.test(v)) return;
    setPrice(v);
    if (pct > 0) {
      const lp = parseFloat(v) || 0;
      const ep = orderType === 'market' ? last : lp > 0 ? lp : last;
      if (ep > 0) {
        const f = Math.pow(10, pair.qty_precision);
        let raw = 0;
        if (marketType === 'spot') raw = side === 'sell' ? baseAvail : spotUSDT / (ep * (1 + feeRate));
        else raw = (avail * leverage) / (ep * (1 + leverage * feeRate));
        const mq = Math.floor(raw * f + 1e-9) / f;
        const val = pct === 100 ? mq : Math.floor(((mq * pct) / 100) * f + 1e-9) / f;
        setQty(val > 0 ? String(val) : '');
      }
    }
  };

  const handleQtyChange = (v: string) => {
    if (!SANITIZE.test(v)) return;
    setQty(v);
    const n = parseFloat(v) || 0;
    if (maxQty > 0 && n > 0) setPct(Math.min(100, (n / maxQty) * 100));
    else setPct(0);
  };

  const sideLabels = marketType === 'spot'
    ? { buy: '买入', sell: '卖出' }
    : marketType === 'leverage'
      ? { buy: '做多', sell: '做空' }
      : { buy: reduceOnly ? '平空' : '开多', sell: reduceOnly ? '平多' : '开空' };

  const buttonLabel = `${sideLabels[side]} ${pair.base}`;

  const validate = (): string => {
    if (!user) return '请先登录后再下单';
    if (!ticker || last <= 0) return '行情数据加载中，请稍候重试';
    if (orderType === 'limit' && !(limitPrice > 0)) return '请输入有效的委托价格';
    if (!(qtyNum > 0)) return '请输入有效的下单数量';
    if (qtyNum < pair.min_qty) return `最小下单数量为 ${pair.min_qty} ${pair.base}`;
    if (notional < pair.min_notional) return `最小下单金额为 ${pair.min_notional} ${pair.quote}`;
    if (marketType !== 'spot') {
      if (leverage < 1 || leverage > maxLev) return `杠杆倍数需在 1x - ${maxLev}x 之间`;
    }
    if (marketType === 'spot' && side === 'buy' && notional + fee > spotUSDT + 1e-6) return 'USDT 可用余额不足';
    if (marketType === 'spot' && side === 'sell' && qtyNum > baseAvail + 1e-9) return `${pair.base} 可用余额不足`;
    if (marketType !== 'spot' && !reduceOnly && margin + fee > avail + 1e-6) return `${marketType === 'futures' ? '合约' : '杠杆'}账户 USDT 可用余额不足`;
    const tpNum = parseFloat(tp);
    const slNum = parseFloat(sl);
    if (tp && tpNum > 0) {
      if (side === 'buy' && tpNum <= effPrice) return '做多止盈价应高于开仓价格';
      if (side === 'sell' && tpNum >= effPrice) return '做空止盈价应低于开仓价格';
    }
    if (sl && slNum > 0) {
      if (side === 'buy' && slNum >= effPrice) return '做多止损价应低于开仓价格';
      if (side === 'sell' && slNum <= effPrice) return '做空止损价应高于开仓价格';
    }
    return '';
  };

  const handleSubmitClick = () => {
    const err = validate();
    if (err) {
      if (!user) {
        toast.info('请先登录', '登录后即可下单交易，新用户注册即送 100,000 USDT');
        router.push('/login');
        return;
      }
      toast.error('下单校验未通过', err);
      return;
    }
    if (prefs.order_confirm) setConfirmOpen(true);
    else executeOrder();
  };

  const executeOrder = async () => {
    if (submitting) return;
    const err = validate();
    if (err) {
      toast.error('下单校验未通过', err);
      setConfirmOpen(false);
      return;
    }
    setSubmitting(true);
    try {
      const body = {
        symbol,
        market_type: marketType,
        side,
        order_type: orderType,
        qty: qtyNum,
        price: orderType === 'limit' ? limitPrice : null,
        leverage: marketType === 'spot' ? 1 : leverage,
        margin_mode: marketType === 'spot' ? 'isolated' : marginMode,
        reduce_only: marketType === 'futures' ? reduceOnly : false,
        tp_price: marketType !== 'spot' && parseFloat(tp) > 0 ? parseFloat(tp) : null,
        sl_price: marketType !== 'spot' && parseFloat(sl) > 0 ? parseFloat(sl) : null,
      };
      const res = await api<{ order: Order; message: string }>('/trade/orders', { method: 'POST', body });
      const o = res.order;
      const execP = o.avg_price || effPrice;
      if (o.status === 'filled') {
        toast.success('下单成功', `${sideLabels[side]} ${pair.base} ${formatQty(qtyNum, pair.qty_precision)} @ ${formatPrice(execP, pair.price_precision)} 已成交`);
      } else if (o.status === 'open' || o.status === 'partial') {
        toast.success('委托已提交', `${res.message} · ${shortSymbol(symbol)} ${formatPrice(o.price || 0, pair.price_precision)} × ${formatQty(qtyNum, pair.qty_precision)}`);
      } else {
        toast.warning('订单已撤销', res.message || o.reject_reason || '订单未能成交');
      }
      setQty('');
      setPct(0);
      setConfirmOpen(false);
      onDone();
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : '下单失败，请稍后重试';
      toast.error('下单失败', msg);
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const presetLevs = (marketType === 'futures' ? [2, 5, 10, 20] : [2, 3, 5, 10]).filter((x) => x <= maxLev);
  if (!presetLevs.includes(maxLev) && maxLev > 1) presetLevs.push(maxLev);

  const fundingRate = ticker?.fundingRate ?? 0.0001;
  const fundingPositive = fundingRate >= 0;

  return (
    <div className="h-full flex flex-col bg-panel min-h-0">
      {/* market type tabs */}
      <div className="h-10 shrink-0 flex items-center border-b border-line px-1">
        {(['spot', 'leverage', 'futures'] as MarketType[]).map((m) => {
          const disabled = m === 'spot' ? !pair.spot_enabled : m === 'leverage' ? !pair.leverage_enabled : !pair.futures_enabled;
          return (
            <button
              key={m}
              disabled={disabled}
              onClick={() => setMarketType(m)}
              className={`relative flex-1 h-full text-md transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${marketType === m ? 'text-ink font-semibold' : 'text-muted hover:text-ink'}`}
            >
              {m === 'spot' ? '现货' : m === 'leverage' ? '杠杆' : '合约'}
              {marketType === m && <span className="absolute left-1/2 -translate-x-1/2 bottom-0 w-7 h-[2px] rounded-full bg-accent" />}
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin p-3 space-y-3">
        {!user && (
          <div className="rounded-lg border border-accent/25 bg-accent/8 px-3 py-2.5 text-sm flex items-center justify-between gap-2">
            <span className="text-muted leading-snug">登录后即可下单<br /><span className="text-ink">新用户送 100,000 USDT</span></span>
            <Link href="/login" className="btn btn-primary btn-sm shrink-0">登录 / 注册</Link>
          </div>
        )}

        {/* side switch */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-panel2">
          {(['buy', 'sell'] as const).map((s) => (
            <button
              key={s}
              onClick={() => { setSide(s); setQty(''); setPct(0); }}
              className={`h-8 rounded-md text-md font-semibold transition-all ${
                side === s
                  ? s === 'buy'
                    ? 'bg-up-soft text-up shadow-sm'
                    : 'bg-down-soft text-down shadow-sm'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {sideLabels[s]}
            </button>
          ))}
        </div>

        {/* order type */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            {(['limit', 'market'] as const).map((t) => (
              <button
                key={t}
                onClick={() => { setOrderType(t); setQty(''); setPct(0); }}
                className={`h-7 px-2.5 rounded text-sm transition-colors ${orderType === t ? 'bg-panel3 text-ink font-medium' : 'text-muted hover:text-ink'}`}
              >
                {t === 'limit' ? '限价委托' : '市价委托'}
              </button>
            ))}
          </div>
          {marketType === 'futures' && (
            <label className="flex items-center gap-1.5 text-sm text-muted cursor-pointer select-none">
              <input
                type="checkbox"
                checked={reduceOnly}
                onChange={(e) => { setReduceOnly(e.target.checked); setQty(''); setPct(0); }}
                className="accent-[var(--accent)] w-3.5 h-3.5"
              />
              只减仓
            </label>
          )}
        </div>

        {/* price */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-sm text-muted">委托价格</span>
            {orderType === 'limit' && (
              <button onClick={() => handlePriceChange(String(formatPrice(last, pair.price_precision).replace(/,/g, '')))} className="text-sm text-accent hover:underline num">
                最新价 {formatPrice(last, pair.price_precision)}
              </button>
            )}
          </div>
          <div className="relative">
            <input
              value={orderType === 'market' ? '' : price}
              onChange={(e) => handlePriceChange(e.target.value)}
              disabled={orderType === 'market'}
              inputMode="decimal"
              placeholder={orderType === 'market' ? '以市场最优价格立即成交' : `请输入价格 (${pair.quote})`}
              className="input h-10 pr-14 num disabled:opacity-60 disabled:cursor-not-allowed"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{pair.quote}</span>
          </div>
        </div>

        {/* qty */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-sm text-muted">数量</span>
            <span className="text-sm text-muted">
              可用 <span className="text-ink num">{user ? (marketType === 'spot' && side === 'sell' ? `${formatQty(baseAvail, pair.qty_precision)} ${pair.base}` : formatUSDT(avail, 2)) : '--'}</span>
            </span>
          </div>
          <div className="relative">
            <input
              value={qty}
              onChange={(e) => handleQtyChange(e.target.value)}
              inputMode="decimal"
              placeholder={`最小 ${pair.min_qty} ${pair.base}`}
              className="input h-10 pr-14 num"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{pair.base}</span>
          </div>
          <div className="mt-2.5 px-1">
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(pct)}
              onChange={(e) => applyPct(Number(e.target.value))}
              className="vg-range w-full"
              style={{ background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${pct}%, var(--line2) ${pct}%, var(--line2) 100%)` }}
            />
            <div className="flex justify-between mt-1.5">
              {[0, 25, 50, 75, 100].map((p) => (
                <button key={p} onClick={() => applyPct(p)} className={`text-2xs num px-1 rounded transition-colors ${Math.round(pct) === p ? 'text-accent' : 'text-muted2 hover:text-ink'}`}>
                  {p}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* leverage & margin mode */}
        {marketType !== 'spot' && (
          <div className="space-y-3 pt-0.5">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm text-muted">保证金模式</span>
                <div className="flex rounded-md bg-panel2 p-0.5">
                  {(['isolated', 'cross'] as MarginMode[]).map((m) => (
                    <button
                      key={m}
                      onClick={() => setMarginMode(m)}
                      className={`h-6 px-2.5 rounded text-xs transition-colors ${marginMode === m ? 'bg-panel3 text-ink font-medium' : 'text-muted hover:text-ink'}`}
                    >
                      {m === 'isolated' ? '逐仓' : '全仓'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm text-muted">杠杆倍数</span>
                <span className="text-sm text-accent font-semibold num">{leverage}x</span>
              </div>
              <div className="flex items-center gap-2.5">
                <button onClick={() => setLeverage((v) => Math.max(1, v - 1))} className="w-7 h-7 rounded bg-panel2 border border-line text-muted hover:text-ink flex items-center justify-center shrink-0">−</button>
                <input
                  type="range"
                  min={1}
                  max={maxLev}
                  step={1}
                  value={leverage}
                  onChange={(e) => { setLeverage(Number(e.target.value)); setQty(''); setPct(0); }}
                  className="vg-range flex-1"
                  style={{ background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${((leverage - 1) / Math.max(1, maxLev - 1)) * 100}%, var(--line2) ${((leverage - 1) / Math.max(1, maxLev - 1)) * 100}%, var(--line2) 100%)` }}
                />
                <button onClick={() => setLeverage((v) => Math.min(maxLev, v + 1))} className="w-7 h-7 rounded bg-panel2 border border-line text-muted hover:text-ink flex items-center justify-center shrink-0">+</button>
              </div>
              <div className="flex items-center gap-1.5 mt-2">
                {presetLevs.map((lv) => (
                  <button
                    key={lv}
                    onClick={() => { setLeverage(lv); setQty(''); setPct(0); }}
                    className={`h-6 px-2 rounded text-xs num transition-colors ${leverage === lv ? 'bg-accent/15 text-accent border border-accent/40' : 'bg-panel2 text-muted border border-line hover:text-ink'}`}
                  >
                    {lv}x
                  </button>
                ))}
                <span className="ml-auto text-2xs text-muted2">最高 {maxLev}x</span>
              </div>
            </div>
          </div>
        )}

        {/* TP / SL */}
        {marketType !== 'spot' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-sm text-muted mb-1.5">止盈价 <span className="text-muted2">(选填)</span></label>
              <div className="relative">
                <input value={tp} onChange={(e) => SANITIZE.test(e.target.value) && setTp(e.target.value)} inputMode="decimal" placeholder="止盈触发价" className="input h-9 pr-11 num text-sm" />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted2">{pair.quote}</span>
              </div>
            </div>
            <div>
              <label className="block text-sm text-muted mb-1.5">止损价 <span className="text-muted2">(选填)</span></label>
              <div className="relative">
                <input value={sl} onChange={(e) => SANITIZE.test(e.target.value) && setSl(e.target.value)} inputMode="decimal" placeholder="止损触发价" className="input h-9 pr-11 num text-sm" />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted2">{pair.quote}</span>
              </div>
            </div>
          </div>
        )}

        {/* estimates */}
        <div className="rounded-lg bg-panel2/70 border border-line px-3 py-2.5 space-y-1.5 text-sm">
          {marketType !== 'spot' && (
            <>
              <div className="flex justify-between"><span className="text-muted">保证金</span><span className="num text-ink">{qtyNum > 0 ? `${formatNumber(margin, 2)} USDT` : '--'}</span></div>
              {marketType === 'leverage' && (
                <div className="flex justify-between"><span className="text-muted">借币金额</span><span className="num text-ink">{qtyNum > 0 ? `${formatNumber(borrow, 2)} USDT` : '--'}</span></div>
              )}
              <div className="flex justify-between">
                <span className="text-muted flex items-center gap-1">预估强平价 <Info size={12} className="text-muted2" /></span>
                <span className="num text-accent">{qtyNum > 0 && liqPrice > 0 ? formatPrice(liqPrice, pair.price_precision) : '--'}</span>
              </div>
            </>
          )}
          <div className="flex justify-between"><span className="text-muted">预估手续费 <span className="text-2xs text-muted2">({(feeRate * 100).toFixed(3)}%)</span></span><span className="num text-ink">{qtyNum > 0 ? `${formatNumber(fee, 4)} USDT` : '--'}</span></div>
          <div className="flex justify-between">
            <span className="text-muted">{marketType === 'spot' ? (side === 'buy' ? '下单总额' : '预计到账') : '订单价值'}</span>
            <span className="num text-ink">{qtyNum > 0 ? `${formatNumber(marketType === 'spot' ? (side === 'buy' ? notional + fee : notional - fee) : notional, 2)} USDT` : '--'}</span>
          </div>
          {marketType === 'futures' && (
            <div className="flex justify-between pt-1 border-t border-line/70">
              <span className="text-muted">资金费率 / 倒计时</span>
              <span className="num">
                <span className={fundingPositive ? 'text-up' : 'text-down'}>{fundingPositive ? '+' : ''}{(fundingRate * 100).toFixed(4)}%</span>
                <span className="text-muted ml-1.5">{formatCountdown(ticker?.nextFundingTime)}</span>
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleSubmitClick}
          disabled={submitting}
          className={`${side === 'buy' ? 'btn-buy' : 'btn-sell'} w-full h-10 text-md`}
        >
          {submitting && <Loader2 size={16} className="animate-spin" />}
          {submitting ? '提交中...' : buttonLabel}
        </button>

        <div className="flex items-start gap-1.5 text-2xs text-muted2 leading-relaxed pb-1">
          <ShieldAlert size={12} className="mt-0.5 shrink-0" />
          {marketType === 'spot'
            ? '现货交易按最新市场价或限价撮合，成交后立即更新余额与持仓。'
            : `${marketType === 'futures' ? '永续合约' : '杠杆交易'}采用虚拟保证金记账，行情波动可能触发强制平仓，请合理控制杠杆与仓位。`}
        </div>
      </div>

      {/* confirm modal */}
      <Modal
        open={confirmOpen}
        onClose={() => { if (!submitting) setConfirmOpen(false); }}
        title="确认订单"
        subtitle="请核对订单信息，确认后立即提交（模拟交易，不涉及真实资金）"
        width={420}
        closeOnOverlay={!submitting}
        footer={
          <>
            <button className="btn btn-outline" disabled={submitting} onClick={() => setConfirmOpen(false)}>取消</button>
            <button className={`${side === 'buy' ? 'btn-buy' : 'btn-sell'} px-6`} disabled={submitting} onClick={executeOrder}>
              {submitting && <Loader2 size={15} className="animate-spin" />}
              {submitting ? '提交中...' : `确认${buttonLabel}`}
            </button>
          </>
        }
      >
        <div className="flex items-center gap-2.5 pb-3 mb-3 border-b border-line">
          <CoinIcon code={pair.base} size={32} />
          <div>
            <div className="text-md font-semibold">{shortSymbol(symbol)} <span className="text-sm font-normal text-muted ml-1">{marketType === 'spot' ? '现货' : marketType === 'leverage' ? `杠杆 ${leverage}x` : `永续合约 ${leverage}x`}</span></div>
            <div className="text-sm text-muted mt-0.5">{orderType === 'limit' ? '限价委托' : '市价委托'} · {marginMode === 'cross' ? '全仓' : '逐仓'}{reduceOnly ? ' · 只减仓' : ''}</div>
          </div>
          <span className={`ml-auto chip ${side === 'buy' ? 'text-up border-up/30 bg-up-soft' : 'text-down border-down/30 bg-down-soft'}`}>{sideLabels[side]}</span>
        </div>
        <div className="space-y-2.5 text-base">
          <div className="flex justify-between"><span className="text-muted">委托价格</span><span className="num">{orderType === 'market' ? '市价 (以实际成交价为准)' : `${formatPrice(limitPrice, pair.price_precision)} ${pair.quote}`}</span></div>
          <div className="flex justify-between"><span className="text-muted">委托数量</span><span className="num">{formatQty(qtyNum, pair.qty_precision)} {pair.base}</span></div>
          <div className="flex justify-between"><span className="text-muted">订单价值</span><span className="num">{formatNumber(notional, 2)} {pair.quote}</span></div>
          {marketType !== 'spot' && (
            <>
              <div className="flex justify-between"><span className="text-muted">保证金 ({marginMode === 'cross' ? '全仓' : '逐仓'})</span><span className="num">{formatNumber(margin, 2)} USDT</span></div>
              {marketType === 'leverage' && <div className="flex justify-between"><span className="text-muted">借币金额</span><span className="num">{formatNumber(borrow, 2)} USDT</span></div>}
              <div className="flex justify-between"><span className="text-muted">预估强平价</span><span className="num text-accent">{liqPrice > 0 ? formatPrice(liqPrice, pair.price_precision) : '--'}</span></div>
            </>
          )}
          <div className="flex justify-between"><span className="text-muted">预估手续费</span><span className="num">{formatNumber(fee, 4)} USDT</span></div>
          {marketType !== 'spot' && (parseFloat(tp) > 0 || parseFloat(sl) > 0) && (
            <div className="flex justify-between"><span className="text-muted">止盈 / 止损</span><span className="num">{parseFloat(tp) > 0 ? formatPrice(parseFloat(tp), pair.price_precision) : '--'} / {parseFloat(sl) > 0 ? formatPrice(parseFloat(sl), pair.price_precision) : '--'}</span></div>
          )}
          <div className="flex justify-between pt-2 border-t border-line"><span className="text-muted">{marketType === 'spot' ? (side === 'buy' ? '预计支付' : '预计到账') : '账户可用'}</span><span className="num font-semibold">{formatNumber(marketType === 'spot' ? (side === 'buy' ? notional + fee : notional - fee) : avail, 2)} USDT</span></div>
        </div>
        {marketType !== 'spot' && (
          <div className="mt-4 rounded-lg bg-accent/8 border border-accent/20 px-3 py-2.5 text-sm text-accent leading-relaxed flex gap-2">
            <ShieldAlert size={15} className="shrink-0 mt-0.5" />
            <span>杠杆会同时放大收益与亏损。当标记价格触及强平价时，系统将自动强制平仓并扣除保证金。请确认您已了解相关风险。</span>
          </div>
        )}
      </Modal>
    </div>
  );
}
