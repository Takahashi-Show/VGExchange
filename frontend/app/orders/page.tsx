'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ClipboardList, Loader2, RefreshCw, XCircle } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Pagination from '@/components/ui/Pagination';
import { EmptyState, TableSkeleton } from '@/components/ui/Bits';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/store/auth';
import { useMarketStore, defaultPair } from '@/lib/store/market';
import { toast } from '@/lib/store/toast';
import {
  MARKET_TYPE_LABEL, ORDER_STATUS_STYLE, REASON_LABEL, formatNumber, formatPct, formatPrice, formatQty,
  formatSigned, formatTime, pnlClass, shortSymbol, statusLabel,
} from '@/lib/format';
import type { Order, Pair, PositionView, Trade } from '@/lib/types';

type TabKey = 'open' | 'history' | 'trades' | 'positions';
const PAGE_SIZE = 15;

const EMPTY = { open: [] as Order[], history: [] as Order[], trades: [] as Trade[], positions: [] as PositionView[], closed: [] as PositionView[] };

export default function OrdersPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const userId = user?.id;
  const pairs = useMarketStore((s) => s.pairs);

  const [data, setData] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<TabKey>('open');
  const [symbolF, setSymbolF] = useState('');
  const [marketF, setMarketF] = useState('');
  const [statusF, setStatusF] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [posScope, setPosScope] = useState<'open' | 'closed'>('open');
  const [cancelingId, setCancelingId] = useState<number | null>(null);
  const [cancelAllOpen, setCancelAllOpen] = useState(false);

  const [posModal, setPosModal] = useState<{ type: 'close' | 'tpsl' | 'margin'; pos: PositionView; repay?: boolean } | null>(null);
  const [closeQty, setCloseQty] = useState('');
  const [tpVal, setTpVal] = useState('');
  const [slVal, setSlVal] = useState('');
  const [marginVal, setMarginVal] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(async (manual = false) => {
    const uid = useAuthStore.getState().user?.id;
    if (!uid) {
      setData(EMPTY);
      setLoaded(true);
      return;
    }
    if (manual) setRefreshing(true);
    try {
      const [oo, oh, tr, pos, closed] = await Promise.all([
        api<{ orders: Order[] }>('/trade/orders?scope=open&limit=200'),
        api<{ orders: Order[] }>('/trade/orders?scope=history&limit=300'),
        api<{ trades: Trade[] }>('/trade/trades?limit=300'),
        api<{ positions: PositionView[] }>('/trade/positions?status=open'),
        api<{ positions: PositionView[] }>('/trade/positions?status=closed&limit=200'),
      ]);
      setData({ open: oo.orders || [], history: oh.orders || [], trades: tr.trades || [], positions: pos.positions || [], closed: closed.positions || [] });
    } catch {
      /* silent */
    } finally {
      setLoaded(true);
      if (manual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    setLoaded(false);
    refresh();
    if (!userId) return;
    const t = setInterval(() => refresh(), 6000);
    return () => clearInterval(t);
  }, [ready, userId, refresh]);

  useEffect(() => {
    setPage(1);
  }, [tab, symbolF, marketF, statusF, dateFrom, dateTo, posScope]);

  const pairOf = (sym: string): Pair => pairs.find((p) => p.symbol === sym) || defaultPair(sym);
  const priceOf = (sym: string, v: number | null | undefined) => formatPrice(v, pairOf(sym).price_precision);
  const qtyOf = (sym: string, v: number | null | undefined) => formatQty(v, pairOf(sym).qty_precision);

  const inRange = (iso: string) => {
    const ts = new Date(iso).getTime();
    if (dateFrom) {
      const from = new Date(`${dateFrom}T00:00:00`).getTime();
      if (ts < from) return false;
    }
    if (dateTo) {
      const to = new Date(`${dateTo}T23:59:59.999`).getTime();
      if (ts > to) return false;
    }
    return true;
  };
  const matchBase = (symbol: string, market: string, timeIso: string, status?: string) => {
    if (symbolF && symbol !== symbolF) return false;
    if (marketF && market !== marketF) return false;
    if (status && statusF && status !== statusF) return false;
    if (!inRange(timeIso)) return false;
    return true;
  };

  const fOpen = useMemo(() => data.open.filter((o) => matchBase(o.symbol, o.market_type, o.created_at)), [data.open, symbolF, marketF, dateFrom, dateTo]);
  const fHistory = useMemo(() => data.history.filter((o) => matchBase(o.symbol, o.market_type, o.created_at, o.status)), [data.history, symbolF, marketF, statusF, dateFrom, dateTo]);
  const fTrades = useMemo(() => data.trades.filter((t) => matchBase(t.symbol, t.market_type, t.created_at)), [data.trades, symbolF, marketF, dateFrom, dateTo]);
  const fPositions = useMemo(() => (posScope === 'open' ? data.positions : data.closed).filter((p) => {
    if (symbolF && p.symbol !== symbolF) return false;
    if (marketF && p.market_type !== marketF) return false;
    if (posScope === 'closed') {
      if (statusF === 'liquidated' && p.status !== 'liquidated') return false;
      if (statusF === 'closed' && p.status !== 'closed') return false;
      if (statusF && !['closed', 'liquidated'].includes(statusF)) return false;
      return inRange(p.closed_at || p.opened_at);
    }
    return inRange(p.opened_at);
  }), [data.positions, data.closed, posScope, symbolF, marketF, statusF, dateFrom, dateTo]);

  const paged = <T,>(list: T[]) => list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const cancelOrder = async (o: Order) => {
    if (cancelingId) return;
    setCancelingId(o.id);
    try {
      await api(`/trade/orders/${o.id}/cancel`, { method: 'POST' });
      toast.success('撤单成功', `${shortSymbol(o.symbol)} 委托已撤销`);
      refresh();
    } catch (e) {
      toast.error('撤单失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setCancelingId(null);
    }
  };

  const doCancelAll = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await api<{ canceled: number; message: string }>('/trade/orders/cancel-all', { method: 'POST', body: { symbol: symbolF || undefined, market_type: marketF || undefined } });
      toast.success('批量撤单完成', res.message);
      setCancelAllOpen(false);
      refresh();
    } catch (e) {
      toast.error('批量撤单失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const openClose = (pos: PositionView, repay = false) => { setCloseQty(String(pos.qty)); setPosModal({ type: 'close', pos, repay }); };
  const openTpsl = (pos: PositionView) => { setTpVal(pos.tp_price ? String(pos.tp_price) : ''); setSlVal(pos.sl_price ? String(pos.sl_price) : ''); setPosModal({ type: 'tpsl', pos }); };
  const openMargin = (pos: PositionView) => { setMarginVal(''); setPosModal({ type: 'margin', pos }); };

  const doClose = async () => {
    if (!posModal || posModal.type !== 'close' || submitting) return;
    const q = parseFloat(closeQty);
    if (!(q > 0) || q > posModal.pos.qty + 1e-9) { toast.error('请输入有效的平仓数量'); return; }
    setSubmitting(true);
    try {
      const res = await api<{ realized_pnl: number }>(`/trade/positions/${posModal.pos.id}/close`, { method: 'POST', body: { qty: q >= posModal.pos.qty - 1e-9 ? null : q } });
      toast.success(posModal.repay ? '还币平仓成功' : '平仓成功', `已实现盈亏 ${formatSigned(res.realized_pnl || 0, 2)} USDT`);
      setPosModal(null);
      refresh();
    } catch (e) {
      toast.error('平仓失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const doTpsl = async () => {
    if (!posModal || posModal.type !== 'tpsl' || submitting) return;
    const tp = tpVal.trim() ? parseFloat(tpVal) : null;
    const sl = slVal.trim() ? parseFloat(slVal) : null;
    if ((tp !== null && !(tp > 0)) || (sl !== null && !(sl > 0))) { toast.error('请输入有效的触发价格'); return; }
    setSubmitting(true);
    try {
      await api(`/trade/positions/${posModal.pos.id}/tpsl`, { method: 'PUT', body: { tp_price: tp, sl_price: sl } });
      toast.success('止盈止损已更新', shortSymbol(posModal.pos.symbol));
      setPosModal(null);
      refresh();
    } catch (e) {
      toast.error('设置失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const doMargin = async () => {
    if (!posModal || posModal.type !== 'margin' || submitting) return;
    const amt = parseFloat(marginVal);
    if (!(amt > 0)) { toast.error('请输入有效的追加金额'); return; }
    setSubmitting(true);
    try {
      await api(`/trade/positions/${posModal.pos.id}/margin`, { method: 'POST', body: { amount: amt } });
      toast.success('追加保证金成功', `已追加 ${formatNumber(amt, 2)} USDT`);
      setPosModal(null);
      refresh();
    } catch (e) {
      toast.error('追加保证金失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  if (!ready || (user && !loaded)) {
    return (
      <div className="max-w-[1480px] mx-auto px-3 sm:px-5 py-5">
        <h1 className="text-[26px] font-bold tracking-tight mb-4">订单</h1>
        <div className="panel"><TableSkeleton rows={8} cols={8} /></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-[560px] mx-auto px-4 py-24">
        <div className="panel p-8 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-accent/15 border border-accent/25 flex items-center justify-center text-accent mb-4"><ClipboardList size={26} /></div>
          <h1 className="text-xl font-bold">登录后管理您的订单</h1>
          <p className="text-md text-muted mt-2 leading-relaxed">查看当前委托、历史委托、成交明细与持仓记录，支持撤单、平仓、止盈止损与追加保证金。</p>
          <div className="flex items-center justify-center gap-3 mt-6">
            <button className="btn btn-primary px-6" onClick={() => router.push('/login')}>立即登录</button>
            <button className="btn btn-outline px-6" onClick={() => router.push('/trade/BTC-USDT')}>先去逛逛行情</button>
          </div>
        </div>
      </div>
    );
  }

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: 'open', label: '当前委托', count: data.open.length },
    { key: 'history', label: '历史委托' },
    { key: 'trades', label: '成交明细' },
    { key: 'positions', label: '持仓', count: data.positions.length },
  ];

  const closePos = posModal?.type === 'close' ? posModal.pos : null;
  const pctClosed = closePos && closePos.qty > 0 ? Math.min(100, ((parseFloat(closeQty) || 0) / closePos.qty) * 100) : 0;
  const estPnl = closePos ? (closePos.side === 'long' ? closePos.mark_price - closePos.entry_price : closePos.entry_price - closePos.mark_price) * (parseFloat(closeQty) || 0) : 0;

  return (
    <div className="max-w-[1480px] mx-auto px-3 sm:px-5 py-5">
      <div className="flex items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">订单</h1>
          <p className="text-md text-muted mt-0.5">统一管理现货、杠杆与永续合约的委托、成交和持仓</p>
        </div>
        <button className="btn btn-outline h-9 text-sm" onClick={() => refresh(true)}><RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> 刷新</button>
      </div>

      <div className="panel overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-3 border-b border-line overflow-x-auto no-scrollbar">
          <div className="flex items-center h-11">
            {tabs.map((t) => (
              <button key={t.key} onClick={() => { setTab(t.key); setStatusF(''); }} className={`tab h-full ${tab === t.key ? 'tab-active' : ''}`}>
                {t.label}
                {t.count !== undefined && t.count > 0 && <span className="text-xs num text-accent">{t.count}</span>}
              </button>
            ))}
          </div>
          {tab === 'open' && fOpen.length > 0 && (
            <button className="btn btn-ghost btn-sm h-7 text-xs text-down hover:text-down shrink-0" onClick={() => setCancelAllOpen(true)}><XCircle size={13} /> 批量撤单 ({fOpen.length})</button>
          )}
        </div>

        {/* filters */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-line bg-panel2/30">
          <select value={symbolF} onChange={(e) => setSymbolF(e.target.value)} className="input h-8 text-sm w-[142px]">
            <option value="">全部交易对</option>
            {pairs.map((p) => <option key={p.symbol} value={p.symbol}>{shortSymbol(p.symbol)}</option>)}
          </select>
          <select value={marketF} onChange={(e) => setMarketF(e.target.value)} className="input h-8 text-sm w-[112px]">
            <option value="">全部类型</option>
            <option value="spot">现货</option><option value="leverage">杠杆</option><option value="futures">永续合约</option>
          </select>
          {tab === 'history' && (
            <select value={statusF} onChange={(e) => setStatusF(e.target.value)} className="input h-8 text-sm w-[112px]">
              <option value="">全部状态</option>
              <option value="filled">已成交</option><option value="canceled">已撤销</option><option value="expired">已过期</option><option value="rejected">已拒绝</option>
            </select>
          )}
          {tab === 'positions' && posScope === 'closed' && (
            <select value={statusF} onChange={(e) => setStatusF(e.target.value)} className="input h-8 text-sm w-[118px]">
              <option value="">全部结果</option><option value="closed">正常平仓</option><option value="liquidated">强制平仓</option>
            </select>
          )}
          <div className="flex items-center gap-1.5 text-sm text-muted">
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="input h-8 text-sm w-[132px]" aria-label="开始日期" />
            <span>至</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="input h-8 text-sm w-[132px]" aria-label="结束日期" />
          </div>
          {(symbolF || marketF || statusF || dateFrom || dateTo) && (
            <button className="btn btn-ghost btn-sm h-8 text-xs" onClick={() => { setSymbolF(''); setMarketF(''); setStatusF(''); setDateFrom(''); setDateTo(''); }}>清空筛选</button>
          )}
          {tab === 'positions' && (
            <div className="ml-auto flex rounded-md bg-panel2 p-0.5">
              {(['open', 'closed'] as const).map((s) => (
                <button key={s} onClick={() => { setPosScope(s); setStatusF(''); }} className={`h-7 px-3 rounded text-sm transition-colors ${posScope === s ? 'bg-panel3 text-ink font-medium' : 'text-muted hover:text-ink'}`}>
                  {s === 'open' ? '当前持仓' : '历史持仓'}
                </button>
              ))}
            </div>
          )}
        </div>

        {tab === 'open' && (
          fOpen.length === 0 ? <EmptyState icon={<ClipboardList size={32} />} title="暂无当前委托" description="限价单提交后若未立即成交，会进入委托队列并显示在这里。" className="py-12" /> : (
            <div className="overflow-x-auto scroll-thin">
              <table className="table-vg min-w-[980px]">
                <thead><tr><th>时间</th><th>订单号</th><th>交易对</th><th>类型</th><th>方向</th><th className="text-right">委托价格</th><th className="text-right">委托数量</th><th className="text-right">已成交</th><th className="text-right">冻结金额</th><th>状态</th><th className="text-right">操作</th></tr></thead>
                <tbody>
                  {fOpen.map((o) => (
                    <tr key={o.id}>
                      <td className="text-muted num text-sm">{formatTime(o.created_at, true)}</td>
                      <td className="text-muted num text-xs">{o.order_no}</td>
                      <td className="font-medium">{shortSymbol(o.symbol)}</td>
                      <td><span className="chip">{MARKET_TYPE_LABEL[o.market_type]}{o.market_type !== 'spot' ? ` ${o.leverage}x` : ''}</span></td>
                      <td className={o.side === 'buy' ? 'text-up font-medium' : 'text-down font-medium'}>{o.side === 'buy' ? '买入' : '卖出'}</td>
                      <td className="text-right num">{o.order_type === 'market' ? '市价' : priceOf(o.symbol, o.price)}</td>
                      <td className="text-right num">{qtyOf(o.symbol, o.qty)}</td>
                      <td className="text-right num text-muted">{qtyOf(o.symbol, o.filled_qty)}</td>
                      <td className="text-right num text-muted">{formatNumber(o.frozen_amount, 4)} {o.frozen_currency || ''}</td>
                      <td><span className={ORDER_STATUS_STYLE[o.status]}>{statusLabel(o.status)}</span></td>
                      <td className="text-right"><button className="btn btn-outline btn-sm h-7 px-3 text-xs" disabled={cancelingId === o.id} onClick={() => cancelOrder(o)}>{cancelingId === o.id ? '撤单中...' : '撤单'}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'history' && (
          fHistory.length === 0 ? <EmptyState icon={<ClipboardList size={32} />} title="暂无历史委托" description="已成交、已撤销或已过期的订单会记录在这里，可按交易对、类型、状态与时间筛选。" className="py-12" /> : (
            <>
              <div className="overflow-x-auto scroll-thin">
                <table className="table-vg min-w-[1250px]">
                  <thead><tr><th>时间</th><th>订单号</th><th>交易对</th><th>类型</th><th>方向</th><th className="text-right">委托价格</th><th className="text-right">委托数量</th><th className="text-right">已成交</th><th className="text-right">成交均价</th><th className="text-right">手续费</th><th className="text-right">已实现盈亏</th><th>状态</th></tr></thead>
                  <tbody>
                    {paged(fHistory).map((o) => (
                      <tr key={o.id}>
                        <td className="text-muted num text-sm">{formatTime(o.created_at, true)}</td>
                        <td className="text-muted num text-xs">{o.order_no}</td>
                        <td className="font-medium">{shortSymbol(o.symbol)}</td>
                        <td><span className="chip">{MARKET_TYPE_LABEL[o.market_type]}{o.market_type !== 'spot' ? ` ${o.leverage}x` : ''}</span></td>
                        <td className={o.side === 'buy' ? 'text-up font-medium' : 'text-down font-medium'}>{o.side === 'buy' ? '买入' : '卖出'}</td>
                        <td className="text-right num">{o.order_type === 'market' ? '市价' : priceOf(o.symbol, o.price)}</td>
                        <td className="text-right num">{qtyOf(o.symbol, o.qty)}</td>
                        <td className="text-right num text-muted">{qtyOf(o.symbol, o.filled_qty)}</td>
                        <td className="text-right num">{o.avg_price ? priceOf(o.symbol, o.avg_price) : '--'}</td>
                        <td className="text-right num text-muted">{formatNumber(o.fee, 4)}</td>
                        <td className={`text-right num ${pnlClass(o.realized_pnl)}`}>{o.realized_pnl ? formatSigned(o.realized_pnl, 2) : '--'}</td>
                        <td><span className={ORDER_STATUS_STYLE[o.status]} title={o.reject_reason || ''}>{statusLabel(o.status)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pageSize={PAGE_SIZE} total={fHistory.length} onChange={setPage} />
            </>
          )
        )}

        {tab === 'trades' && (
          fTrades.length === 0 ? <EmptyState icon={<ClipboardList size={32} />} title="暂无成交明细" description="每一笔成交的价格、数量、手续费、角色与已实现盈亏都会记录在这里。" className="py-12" /> : (
            <>
              <div className="overflow-x-auto scroll-thin">
                <table className="table-vg min-w-[1080px]">
                  <thead><tr><th>时间</th><th>成交单号</th><th>交易对</th><th>类型</th><th>方向</th><th className="text-right">成交价格</th><th className="text-right">成交数量</th><th className="text-right">成交额</th><th className="text-right">手续费</th><th className="text-right">已实现盈亏</th><th>角色</th></tr></thead>
                  <tbody>
                    {paged(fTrades).map((t) => (
                      <tr key={t.id}>
                        <td className="text-muted num text-sm">{formatTime(t.created_at, true)}</td>
                        <td className="text-muted num text-xs">{t.trade_no}</td>
                        <td className="font-medium">{shortSymbol(t.symbol)}</td>
                        <td><span className="chip">{MARKET_TYPE_LABEL[t.market_type]}</span></td>
                        <td className={t.side === 'buy' ? 'text-up font-medium' : 'text-down font-medium'}>{t.side === 'buy' ? '买入' : '卖出'}</td>
                        <td className="text-right num">{priceOf(t.symbol, t.price)}</td>
                        <td className="text-right num">{qtyOf(t.symbol, t.qty)}</td>
                        <td className="text-right num">{formatNumber(t.quote_qty, 2)}</td>
                        <td className="text-right num text-muted">{formatNumber(t.fee, 4)}</td>
                        <td className={`text-right num ${pnlClass(t.realized_pnl)}`}>{t.realized_pnl ? formatSigned(t.realized_pnl, 2) : '--'}</td>
                        <td><span className="chip">{t.role === 'maker' ? 'Maker' : 'Taker'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pageSize={PAGE_SIZE} total={fTrades.length} onChange={setPage} />
            </>
          )
        )}

        {tab === 'positions' && (
          posScope === 'open' ? (
            fPositions.length === 0 ? <EmptyState icon={<ClipboardList size={32} />} title="暂无持仓" description="在交易页的杠杆或合约模式中开仓后，持仓会实时显示在这里。" className="py-12" action={<button className="btn btn-primary btn-sm" onClick={() => router.push('/trade/BTC-USDT?mode=futures')}>前往合约交易</button>} /> : (
              <div className="overflow-x-auto scroll-thin">
                <table className="table-vg min-w-[1300px]">
                  <thead><tr><th>开仓时间</th><th>交易对</th><th>类型</th><th>方向</th><th className="text-right">杠杆</th><th className="text-right">数量</th><th className="text-right">开仓均价</th><th className="text-right">标记价格</th><th className="text-right">未实现盈亏 (ROE)</th><th className="text-right">保证金</th><th className="text-right">强平价</th><th className="text-right">风险率</th><th className="text-right">操作</th></tr></thead>
                  <tbody>
                    {fPositions.map((p) => {
                      const risk = p.margin_ratio;
                      const riskColor = risk >= 80 ? 'text-down' : risk >= 50 ? 'text-accent' : 'text-muted';
                      return (
                        <tr key={p.id}>
                          <td className="text-muted num text-sm">{formatTime(p.opened_at, true)}</td>
                          <td className="font-medium">{shortSymbol(p.symbol)}</td>
                          <td><span className="chip">{p.market_type === 'futures' ? '永续' : '杠杆'} · {p.margin_mode === 'cross' ? '全仓' : '逐仓'}</span></td>
                          <td><span className={`inline-flex items-center h-5 px-1.5 rounded text-xs font-semibold ${p.side === 'long' ? 'text-up bg-up-soft' : 'text-down bg-down-soft'}`}>{p.side === 'long' ? '多' : '空'}</span></td>
                          <td className="text-right num">{p.leverage}x</td>
                          <td className="text-right num">{qtyOf(p.symbol, p.qty)}</td>
                          <td className="text-right num">{priceOf(p.symbol, p.entry_price)}</td>
                          <td className="text-right num">{priceOf(p.symbol, p.mark_price)}</td>
                          <td className={`text-right num ${pnlClass(p.unrealized_pnl)}`}><div className="font-medium">{formatSigned(p.unrealized_pnl, 2)}</div><div className="text-xs opacity-80">{formatPct(p.unrealized_pnl_pct)}</div></td>
                          <td className="text-right num">{formatNumber(p.margin, 2)}</td>
                          <td className="text-right num text-accent">{priceOf(p.symbol, p.liq_price)}</td>
                          <td className={`text-right num ${riskColor}`}>{p.margin_ratio >= 999 ? '--' : formatPct(p.margin_ratio, 2, false)}</td>
                          <td className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button className="btn btn-outline btn-sm h-6 px-2 text-xs" onClick={() => openClose(p, p.market_type === 'leverage')}>{p.market_type === 'leverage' ? '还币' : '平仓'}</button>
                              <button className="btn btn-ghost btn-sm h-6 px-2 text-xs" onClick={() => openTpsl(p)}>止盈止损</button>
                              <button className="btn btn-ghost btn-sm h-6 px-2 text-xs" onClick={() => openMargin(p)}>追加</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            fPositions.length === 0 ? <EmptyState icon={<ClipboardList size={32} />} title="暂无历史持仓" description="已平仓或强制平仓的杠杆/合约持仓会归档在这里。" className="py-12" /> : (
              <>
                <div className="overflow-x-auto scroll-thin">
                  <table className="table-vg min-w-[1180px]">
                    <thead><tr><th>平仓时间</th><th>交易对</th><th>类型</th><th>方向</th><th className="text-right">杠杆</th><th className="text-right">数量</th><th className="text-right">开仓均价</th><th className="text-right">平仓均价</th><th className="text-right">保证金</th><th className="text-right">已实现盈亏</th><th className="text-right">资金费</th><th>平仓原因</th><th>结果</th></tr></thead>
                    <tbody>
                      {paged(fPositions).map((p) => (
                        <tr key={p.id}>
                          <td className="text-muted num text-sm">{formatTime(p.closed_at, true)}</td>
                          <td className="font-medium">{shortSymbol(p.symbol)}</td>
                          <td><span className="chip">{p.market_type === 'futures' ? '永续' : '杠杆'} · {p.margin_mode === 'cross' ? '全仓' : '逐仓'}</span></td>
                          <td><span className={`inline-flex items-center h-5 px-1.5 rounded text-xs font-semibold ${p.side === 'long' ? 'text-up bg-up-soft' : 'text-down bg-down-soft'}`}>{p.side === 'long' ? '多' : '空'}</span></td>
                          <td className="text-right num">{p.leverage}x</td>
                          <td className="text-right num">{qtyOf(p.symbol, p.qty)}</td>
                          <td className="text-right num">{priceOf(p.symbol, p.entry_price)}</td>
                          <td className="text-right num">{priceOf(p.symbol, p.mark_price)}</td>
                          <td className="text-right num text-muted">{formatNumber(p.margin, 2)}</td>
                          <td className={`text-right num font-medium ${pnlClass(p.realized_pnl)}`}>{formatSigned(p.realized_pnl, 2)}</td>
                          <td className={`text-right num ${pnlClass(p.funding_fee)}`}>{p.funding_fee ? formatSigned(p.funding_fee, 4) : '--'}</td>
                          <td className="text-muted">{REASON_LABEL[p.close_reason || ''] || p.close_reason || '--'}</td>
                          <td><span className={p.status === 'liquidated' ? 'text-down' : 'text-muted'}>{p.status === 'liquidated' ? '强制平仓' : '已平仓'}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} pageSize={PAGE_SIZE} total={fPositions.length} onChange={setPage} />
              </>
            )
          )
        )}
      </div>

      {/* close modal */}
      <Modal open={posModal?.type === 'close'} onClose={() => { if (!submitting) setPosModal(null); }} title={posModal?.type === 'close' && posModal.repay ? '还币平仓' : '平仓确认'} subtitle={closePos ? `${shortSymbol(closePos.symbol)} · ${closePos.side === 'long' ? '多头' : '空头'} · ${closePos.leverage}x` : ''} width={420}
        footer={<><button className="btn btn-outline" disabled={submitting} onClick={() => setPosModal(null)}>取消</button><button className="btn btn-primary px-5" disabled={submitting} onClick={doClose}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认{posModal?.type === 'close' && posModal.repay ? '还币' : '平仓'}</button></>}>
        {closePos && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div className="rounded-lg bg-panel2 p-2.5"><div className="text-muted">开仓均价</div><div className="num mt-1">{priceOf(closePos.symbol, closePos.entry_price)}</div></div>
              <div className="rounded-lg bg-panel2 p-2.5"><div className="text-muted">标记价格</div><div className="num mt-1">{priceOf(closePos.symbol, closePos.mark_price)}</div></div>
              <div className="rounded-lg bg-panel2 p-2.5"><div className="text-muted">持仓数量</div><div className="num mt-1">{qtyOf(closePos.symbol, closePos.qty)}</div></div>
            </div>
            <div>
              <label className="label">平仓数量</label>
              <div className="relative"><input value={closeQty} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setCloseQty(e.target.value)} inputMode="decimal" className="input h-10 pr-16 num" /><button onClick={() => setCloseQty(String(closePos.qty))} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-accent">全部</button></div>
              <div className="mt-2.5 flex items-center gap-2"><input type="range" min={0} max={100} step={1} value={Math.round(pctClosed)} onChange={(e) => setCloseQty(String((closePos.qty * Number(e.target.value)) / 100))} className="vg-range flex-1" /><span className="text-sm num text-muted w-10 text-right">{pctClosed.toFixed(0)}%</span></div>
            </div>
            <div className="rounded-lg bg-panel2 border border-line px-3 py-2.5 text-sm space-y-1.5">
              <div className="flex justify-between"><span className="text-muted">预计平仓盈亏（不含手续费）</span><span className={`num font-medium ${pnlClass(estPnl)}`}>{formatSigned(estPnl, 2)} USDT</span></div>
              <div className="flex justify-between"><span className="text-muted">平仓方式</span><span>市价立即成交</span></div>
            </div>
          </div>
        )}
      </Modal>

      {/* tpsl modal */}
      <Modal open={posModal?.type === 'tpsl'} onClose={() => { if (!submitting) setPosModal(null); }} title="设置止盈 / 止损" subtitle={posModal?.type === 'tpsl' ? `${shortSymbol(posModal.pos.symbol)} · 标记价格 ${priceOf(posModal.pos.symbol, posModal.pos.mark_price)}` : ''} width={420}
        footer={<><button className="btn btn-outline" disabled={submitting} onClick={() => setPosModal(null)}>取消</button><button className="btn btn-primary px-5" disabled={submitting} onClick={doTpsl}>{submitting && <Loader2 size={15} className="animate-spin" />} 保存设置</button></>}>
        {posModal?.type === 'tpsl' && (
          <div className="space-y-3">
            <div><label className="label">止盈触发价</label><input value={tpVal} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setTpVal(e.target.value)} inputMode="decimal" className="input h-10 num" placeholder={posModal.pos.side === 'long' ? '应高于标记价格' : '应低于标记价格'} /></div>
            <div><label className="label">止损触发价</label><input value={slVal} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setSlVal(e.target.value)} inputMode="decimal" className="input h-10 num" placeholder={posModal.pos.side === 'long' ? '应低于标记价格' : '应高于标记价格'} /></div>
            <div className="text-xs text-muted leading-relaxed rounded-lg bg-panel2 border border-line px-3 py-2.5">标记价格触及触发价时，系统将以市价自动平掉全部持仓。留空并保存可取消对应条件。</div>
          </div>
        )}
      </Modal>

      {/* margin modal */}
      <Modal open={posModal?.type === 'margin'} onClose={() => { if (!submitting) setPosModal(null); }} title="追加保证金" subtitle={posModal?.type === 'margin' ? `${shortSymbol(posModal.pos.symbol)} · 当前保证金 ${formatNumber(posModal.pos.margin, 2)} USDT` : ''} width={400}
        footer={<><button className="btn btn-outline" disabled={submitting} onClick={() => setPosModal(null)}>取消</button><button className="btn btn-primary px-5" disabled={submitting} onClick={doMargin}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认追加</button></>}>
        {posModal?.type === 'margin' && (
          <div className="space-y-3">
            <div><label className="label">追加金额 (USDT)</label><input value={marginVal} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setMarginVal(e.target.value)} inputMode="decimal" placeholder="例如 100" className="input h-10 num" /><div className="flex gap-2 mt-2">{[50, 100, 500, 1000].map((v) => <button key={v} onClick={() => setMarginVal(String(v))} className="btn btn-outline btn-sm text-xs num flex-1">{v}</button>)}</div></div>
            <div className="text-xs text-muted leading-relaxed rounded-lg bg-panel2 border border-line px-3 py-2.5">追加保证金将从{posModal.pos.market_type === 'futures' ? '合约账户' : '现货账户'}可用 USDT 中划入，降低杠杆并推远强平价。</div>
          </div>
        )}
      </Modal>

      {/* batch cancel modal */}
      <Modal open={cancelAllOpen} onClose={() => { if (!submitting) setCancelAllOpen(false); }} title="批量撤单" subtitle={`即将撤销${symbolF ? ` ${shortSymbol(symbolF)} ` : '当前筛选下'}的 ${fOpen.length} 笔委托，冻结资金将立即释放。`} width={380} danger
        footer={<><button className="btn btn-outline" disabled={submitting} onClick={() => setCancelAllOpen(false)}>再想想</button><button className="btn btn-danger px-5" disabled={submitting} onClick={doCancelAll}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认全部撤单</button></>}>
        <div className="text-sm text-muted leading-relaxed">撤单后未成交部分不再撮合，订单状态变为“已撤销”。该操作不可恢复。</div>
      </Modal>
    </div>
  );
}
