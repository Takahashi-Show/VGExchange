'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ClipboardList, Loader2, RefreshCw, XCircle } from 'lucide-react';
import Modal from '../ui/Modal';
import { EmptyState, TableSkeleton } from '../ui/Bits';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';
import {
  MARKET_TYPE_LABEL, ORDER_STATUS_STYLE, formatNumber, formatPct, formatPrice, formatQty,
  formatSigned, formatTime, pnlClass, shortSymbol, statusLabel,
} from '@/lib/format';
import type { Order, Pair, PositionView, Trade, User } from '@/lib/types';

interface Props {
  symbol: string;
  user: User | null;
  pairs: Pair[];
  ordersOpen: Order[];
  ordersHistory: Order[];
  trades: Trade[];
  positions: PositionView[];
  loaded: boolean;
  onlyCurrent: boolean;
  setOnlyCurrent: (v: boolean) => void;
  onRefresh: () => void;
  onGoLogin: () => void;
}

type TabKey = 'open' | 'history' | 'trades' | 'positions';
type ModalState =
  | { type: 'close'; pos: PositionView; repay?: boolean }
  | { type: 'tpsl'; pos: PositionView }
  | { type: 'margin'; pos: PositionView }
  | { type: 'cancelAll' }
  | null;

export default function BottomTabs({
  symbol, user, pairs, ordersOpen, ordersHistory, trades, positions, loaded,
  onlyCurrent, setOnlyCurrent, onRefresh, onGoLogin,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>('open');
  const [modal, setModal] = useState<ModalState>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancelingId, setCancelingId] = useState<number | null>(null);
  const [closeQty, setCloseQty] = useState('');
  const [tpVal, setTpVal] = useState('');
  const [slVal, setSlVal] = useState('');
  const [marginVal, setMarginVal] = useState('');

  useEffect(() => {
    setModal(null);
  }, [symbol]);

  const pairOf = (sym: string): Pair | undefined => pairs.find((p) => p.symbol === sym);
  const priceOf = (sym: string, v: number | null | undefined) => formatPrice(v, pairOf(sym)?.price_precision);
  const qtyOf = (sym: string, v: number | null | undefined) => formatQty(v, pairOf(sym)?.qty_precision ?? 6);

  const fOpen = useMemo(() => (onlyCurrent ? ordersOpen.filter((o) => o.symbol === symbol) : ordersOpen), [ordersOpen, onlyCurrent, symbol]);
  const fHistory = useMemo(() => (onlyCurrent ? ordersHistory.filter((o) => o.symbol === symbol) : ordersHistory), [ordersHistory, onlyCurrent, symbol]);
  const fTrades = useMemo(() => (onlyCurrent ? trades.filter((t) => t.symbol === symbol) : trades), [trades, onlyCurrent, symbol]);
  const fPositions = useMemo(() => (onlyCurrent ? positions.filter((p) => p.symbol === symbol) : positions), [positions, onlyCurrent, symbol]);

  const cancelOrder = async (o: Order) => {
    if (cancelingId) return;
    setCancelingId(o.id);
    try {
      await api(`/trade/orders/${o.id}/cancel`, { method: 'POST' });
      toast.success('撤单成功', `${shortSymbol(o.symbol)} ${o.side === 'buy' ? '买入' : '卖出'}委托已撤销`);
      onRefresh();
    } catch (e) {
      toast.error('撤单失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setCancelingId(null);
    }
  };

  const openCloseModal = (pos: PositionView, repay = false) => {
    setCloseQty(String(pos.qty));
    setModal({ type: 'close', pos, repay });
  };
  const openTpslModal = (pos: PositionView) => {
    setTpVal(pos.tp_price ? String(pos.tp_price) : '');
    setSlVal(pos.sl_price ? String(pos.sl_price) : '');
    setModal({ type: 'tpsl', pos });
  };
  const openMarginModal = (pos: PositionView) => {
    setMarginVal('');
    setModal({ type: 'margin', pos });
  };

  const doClose = async () => {
    if (!modal || modal.type !== 'close' || submitting) return;
    const pos = modal.pos;
    const q = parseFloat(closeQty);
    if (!(q > 0)) {
      toast.error('请输入有效的平仓数量');
      return;
    }
    if (q > pos.qty + 1e-9) {
      toast.error('平仓数量超过持仓数量');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api<{ message: string; realized_pnl: number }>(`/trade/positions/${pos.id}/close`, {
        method: 'POST',
        body: { qty: q >= pos.qty - 1e-9 ? null : q },
      });
      const pnl = res.realized_pnl || 0;
      toast.success(modal.repay ? '还币平仓成功' : '平仓成功', `${shortSymbol(pos.symbol)} 已实现盈亏 ${formatSigned(pnl, 2)} USDT`);
      setModal(null);
      onRefresh();
    } catch (e) {
      toast.error('平仓失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const doTpsl = async () => {
    if (!modal || modal.type !== 'tpsl' || submitting) return;
    const tp = tpVal.trim() ? parseFloat(tpVal) : null;
    const sl = slVal.trim() ? parseFloat(slVal) : null;
    if (tp !== null && !(tp > 0)) {
      toast.error('请输入有效的止盈价格');
      return;
    }
    if (sl !== null && !(sl > 0)) {
      toast.error('请输入有效的止损价格');
      return;
    }
    setSubmitting(true);
    try {
      await api(`/trade/positions/${modal.pos.id}/tpsl`, { method: 'PUT', body: { tp_price: tp, sl_price: sl } });
      toast.success('止盈止损已更新', `${shortSymbol(modal.pos.symbol)} 设置已生效`);
      setModal(null);
      onRefresh();
    } catch (e) {
      toast.error('设置失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const doMargin = async () => {
    if (!modal || modal.type !== 'margin' || submitting) return;
    const amt = parseFloat(marginVal);
    if (!(amt > 0)) {
      toast.error('请输入有效的追加金额');
      return;
    }
    setSubmitting(true);
    try {
      await api(`/trade/positions/${modal.pos.id}/margin`, { method: 'POST', body: { amount: amt } });
      toast.success('追加保证金成功', `已追加 ${formatNumber(amt, 2)} USDT，强平价已更新`);
      setModal(null);
      onRefresh();
    } catch (e) {
      toast.error('追加保证金失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const doCancelAll = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await api<{ canceled: number; message: string }>('/trade/orders/cancel-all', {
        method: 'POST',
        body: onlyCurrent ? { symbol } : {},
      });
      toast.success('批量撤单完成', res.message);
      setModal(null);
      onRefresh();
    } catch (e) {
      toast.error('批量撤单失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: 'open', label: '当前委托', count: fOpen.length },
    { key: 'history', label: '历史委托' },
    { key: 'trades', label: '成交明细' },
    { key: 'positions', label: '持仓', count: fPositions.length },
  ];

  const renderContent = () => {
    if (!user) {
      return (
        <EmptyState
          icon={<ClipboardList size={30} />}
          title="登录后查看委托、成交与持仓"
          description="登录账户即可同步当前委托、历史委托、成交明细和杠杆/合约持仓。"
          action={<button className="btn btn-primary btn-sm" onClick={onGoLogin}>立即登录</button>}
          className="py-8"
        />
      );
    }
    if (!loaded) return <TableSkeleton rows={3} cols={7} />;

    if (tab === 'open') {
      if (!fOpen.length) return <EmptyState icon={<ClipboardList size={28} />} title="暂无当前委托" description={onlyCurrent ? '当前交易对没有挂单中的委托，切换到“全部交易对”可查看其他委托。' : '您还没有挂单中的委托，限价单提交后会显示在这里等待成交。'} className="py-8" />;
      return (
        <table className="table-vg min-w-[900px]">
          <thead className="sticky top-0 z-10 bg-panel">
            <tr>
              <th>时间</th><th>交易对</th><th>类型</th><th>方向</th><th className="text-right">委托价格</th><th className="text-right">委托数量</th><th className="text-right">已成交</th><th>状态</th><th className="text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {fOpen.map((o) => (
              <tr key={o.id}>
                <td className="text-muted num text-sm">{formatTime(o.created_at, true)}</td>
                <td className="font-medium">{shortSymbol(o.symbol)}</td>
                <td><span className="chip">{MARKET_TYPE_LABEL[o.market_type]}{o.market_type !== 'spot' ? ` ${o.leverage}x` : ''}</span></td>
                <td className={o.side === 'buy' ? 'text-up font-medium' : 'text-down font-medium'}>{o.side === 'buy' ? '买入' : '卖出'}</td>
                <td className="text-right num">{o.order_type === 'market' ? '市价' : priceOf(o.symbol, o.price)}</td>
                <td className="text-right num">{qtyOf(o.symbol, o.qty)}</td>
                <td className="text-right num text-muted">{qtyOf(o.symbol, o.filled_qty)}</td>
                <td><span className={ORDER_STATUS_STYLE[o.status]}>{statusLabel(o.status)}</span></td>
                <td className="text-right">
                  <button className="btn btn-outline btn-sm h-6 px-2 text-xs" disabled={cancelingId === o.id} onClick={() => cancelOrder(o)}>
                    {cancelingId === o.id ? '撤单中...' : '撤单'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    if (tab === 'history') {
      if (!fHistory.length) return <EmptyState icon={<ClipboardList size={28} />} title="暂无历史委托" description="已成交、已撤销或已过期的订单会记录在这里。" className="py-8" />;
      return (
        <table className="table-vg min-w-[1150px]">
          <thead className="sticky top-0 z-10 bg-panel">
            <tr>
              <th>时间</th><th>交易对</th><th>类型</th><th>方向</th><th className="text-right">委托价格</th><th className="text-right">委托数量</th><th className="text-right">已成交</th><th className="text-right">成交均价</th><th className="text-right">手续费</th><th className="text-right">已实现盈亏</th><th>状态</th>
            </tr>
          </thead>
          <tbody>
            {fHistory.map((o) => (
              <tr key={o.id}>
                <td className="text-muted num text-sm">{formatTime(o.created_at, true)}</td>
                <td className="font-medium">{shortSymbol(o.symbol)}</td>
                <td><span className="chip">{MARKET_TYPE_LABEL[o.market_type]}{o.market_type !== 'spot' ? ` ${o.leverage}x` : ''}</span></td>
                <td className={o.side === 'buy' ? 'text-up font-medium' : 'text-down font-medium'}>{o.side === 'buy' ? '买入' : '卖出'}</td>
                <td className="text-right num">{o.order_type === 'market' ? '市价' : priceOf(o.symbol, o.price)}</td>
                <td className="text-right num">{qtyOf(o.symbol, o.qty)}</td>
                <td className="text-right num text-muted">{qtyOf(o.symbol, o.filled_qty)}</td>
                <td className="text-right num">{o.avg_price ? priceOf(o.symbol, o.avg_price) : '--'}</td>
                <td className="text-right num text-muted">{formatNumber(o.fee, 4)}</td>
                <td className={`text-right num ${pnlClass(o.realized_pnl)}`}>{o.realized_pnl ? formatSigned(o.realized_pnl, 2) : '--'}</td>
                <td>
                  <span className={ORDER_STATUS_STYLE[o.status]} title={o.reject_reason || ''}>{statusLabel(o.status)}</span>
                  {o.reject_reason && <span className="text-muted2 text-xs ml-1" title={o.reject_reason}>ⓘ</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    if (tab === 'trades') {
      if (!fTrades.length) return <EmptyState icon={<ClipboardList size={28} />} title="暂无成交明细" description="订单成交后，每一笔成交的价格、数量、手续费与盈亏都会记录在这里。" className="py-8" />;
      return (
        <table className="table-vg min-w-[1000px]">
          <thead className="sticky top-0 z-10 bg-panel">
            <tr>
              <th>时间</th><th>交易对</th><th>类型</th><th>方向</th><th className="text-right">成交价格</th><th className="text-right">成交数量</th><th className="text-right">成交额</th><th className="text-right">手续费</th><th className="text-right">已实现盈亏</th><th>角色</th>
            </tr>
          </thead>
          <tbody>
            {fTrades.map((t) => (
              <tr key={t.id}>
                <td className="text-muted num text-sm">{formatTime(t.created_at, true)}</td>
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
      );
    }

    // positions
    if (!fPositions.length) {
      return <EmptyState icon={<ClipboardList size={28} />} title="暂无持仓" description="在右侧下单面板切换到“杠杆”或“合约”并开仓，持仓、保证金、强平价与未实现盈亏会实时显示在这里。" className="py-8" />;
    }
    return (
      <table className="table-vg min-w-[1280px]">
        <thead className="sticky top-0 z-10 bg-panel">
          <tr>
            <th>交易对</th><th>类型</th><th>方向</th><th className="text-right">杠杆</th><th className="text-right">数量</th><th className="text-right">开仓均价</th><th className="text-right">标记价格</th><th className="text-right">未实现盈亏 (ROE)</th><th className="text-right">保证金</th><th className="text-right">强平价</th><th className="text-right">风险率</th><th className="text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          {fPositions.map((p) => {
            const risk = p.margin_ratio;
            const riskColor = risk >= 80 ? 'text-down' : risk >= 50 ? 'text-accent' : 'text-muted';
            return (
              <tr key={p.id}>
                <td className="font-medium">{shortSymbol(p.symbol)}</td>
                <td><span className="chip">{p.market_type === 'futures' ? '永续' : '杠杆'} · {p.margin_mode === 'cross' ? '全仓' : '逐仓'}</span></td>
                <td>
                  <span className={`inline-flex items-center h-5 px-1.5 rounded text-xs font-semibold ${p.side === 'long' ? 'text-up bg-up-soft' : 'text-down bg-down-soft'}`}>{p.side === 'long' ? '多' : '空'}</span>
                </td>
                <td className="text-right num">{p.leverage}x</td>
                <td className="text-right num">{qtyOf(p.symbol, p.qty)}</td>
                <td className="text-right num">{priceOf(p.symbol, p.entry_price)}</td>
                <td className="text-right num">{priceOf(p.symbol, p.mark_price)}</td>
                <td className={`text-right num ${pnlClass(p.unrealized_pnl)}`}>
                  <div className="font-medium">{formatSigned(p.unrealized_pnl, 2)}</div>
                  <div className="text-xs opacity-80">{formatPct(p.unrealized_pnl_pct)}</div>
                </td>
                <td className="text-right num">{formatNumber(p.margin, 2)}</td>
                <td className="text-right num text-accent">{priceOf(p.symbol, p.liq_price)}</td>
                <td className={`text-right num ${riskColor}`}>{p.margin_ratio >= 999 ? '--' : formatPct(p.margin_ratio, 2, false)}</td>
                <td className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button className="btn btn-outline btn-sm h-6 px-2 text-xs" onClick={() => openCloseModal(p, p.market_type === 'leverage')}>{p.market_type === 'leverage' ? '还币' : '平仓'}</button>
                    <button className="btn btn-ghost btn-sm h-6 px-2 text-xs" onClick={() => openTpslModal(p)}>止盈止损</button>
                    <button className="btn btn-ghost btn-sm h-6 px-2 text-xs" onClick={() => openMarginModal(p)}>追加</button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  const closePos = modal?.type === 'close' ? modal.pos : null;
  const pctClosed = closePos && closePos.qty > 0 ? Math.min(100, ((parseFloat(closeQty) || 0) / closePos.qty) * 100) : 0;
  const estPnl = closePos
    ? (closePos.side === 'long' ? (closePos.mark_price - closePos.entry_price) : (closePos.entry_price - closePos.mark_price)) * (parseFloat(closeQty) || 0)
    : 0;

  return (
    <div className="flex flex-col h-full min-h-0 bg-panel">
      <div className="h-9 shrink-0 flex items-center justify-between gap-2 px-2 border-b border-line">
        <div className="flex items-center h-full overflow-x-auto no-scrollbar">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)} className={`tab h-full px-2.5 text-sm ${tab === t.key ? 'tab-active' : ''}`}>
              {t.label}
              {t.count !== undefined && t.count > 0 && <span className="text-xs num text-accent">{t.count}</span>}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="hidden sm:flex items-center gap-1.5 text-xs text-muted cursor-pointer select-none">
            <input type="checkbox" checked={onlyCurrent} onChange={(e) => setOnlyCurrent(e.target.checked)} className="accent-[var(--accent)] w-3 h-3" />
            仅当前交易对
          </label>
          {tab === 'open' && fOpen.length > 0 && (
            <button onClick={() => setModal({ type: 'cancelAll' })} className="btn btn-ghost btn-sm h-6 px-2 text-xs text-down hover:text-down">
              <XCircle size={12} /> 全部撤单
            </button>
          )}
          <button onClick={onRefresh} className="w-6 h-6 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-[var(--hover)]" title="刷新">
            <RefreshCw size={13} />
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-auto scroll-thin">{renderContent()}</div>

      {/* close position modal */}
      <Modal
        open={modal?.type === 'close'}
        onClose={() => { if (!submitting) setModal(null); }}
        title={modal?.type === 'close' && modal.repay ? '还币平仓' : '平仓确认'}
        subtitle={closePos ? `${shortSymbol(closePos.symbol)} · ${closePos.side === 'long' ? '多头' : '空头'} · ${closePos.leverage}x ${closePos.market_type === 'futures' ? '永续' : '杠杆'}` : ''}
        width={420}
        footer={
          <>
            <button className="btn btn-outline" disabled={submitting} onClick={() => setModal(null)}>取消</button>
            <button className="btn btn-primary px-5" disabled={submitting} onClick={doClose}>
              {submitting && <Loader2 size={15} className="animate-spin" />} 确认{modal?.type === 'close' && modal.repay ? '还币' : '平仓'}
            </button>
          </>
        }
      >
        {closePos && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div className="rounded-lg bg-panel2 p-2.5"><div className="text-muted">开仓均价</div><div className="num text-ink mt-1">{priceOf(closePos.symbol, closePos.entry_price)}</div></div>
              <div className="rounded-lg bg-panel2 p-2.5"><div className="text-muted">标记价格</div><div className="num text-ink mt-1">{priceOf(closePos.symbol, closePos.mark_price)}</div></div>
              <div className="rounded-lg bg-panel2 p-2.5"><div className="text-muted">持仓数量</div><div className="num text-ink mt-1">{qtyOf(closePos.symbol, closePos.qty)}</div></div>
            </div>
            <div>
              <label className="label">平仓数量 ({closePos.market_type === 'leverage' ? '还币数量' : '张数/币数'})</label>
              <div className="relative">
                <input value={closeQty} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setCloseQty(e.target.value)} inputMode="decimal" className="input h-10 pr-16 num" />
                <button onClick={() => setCloseQty(String(closePos.qty))} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-accent hover:underline">全部</button>
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <input type="range" min={0} max={100} step={1} value={Math.round(pctClosed)} onChange={(e) => setCloseQty(String((closePos.qty * Number(e.target.value)) / 100))} className="vg-range flex-1" />
                <span className="text-sm num text-muted w-10 text-right">{pctClosed.toFixed(0)}%</span>
              </div>
            </div>
            <div className="rounded-lg bg-panel2 border border-line px-3 py-2.5 text-sm space-y-1.5">
              <div className="flex justify-between"><span className="text-muted">预计平仓盈亏（不含手续费）</span><span className={`num font-medium ${pnlClass(estPnl)}`}>{formatSigned(estPnl, 2)} USDT</span></div>
              <div className="flex justify-between"><span className="text-muted">平仓方式</span><span>市价立即成交</span></div>
              {modal?.type === 'close' && modal.repay && <div className="text-xs text-muted2 leading-relaxed">还币平仓将按当前市价卖出/买入对应资产归还借币，并释放剩余保证金。</div>}
            </div>
          </div>
        )}
      </Modal>

      {/* tpsl modal */}
      <Modal
        open={modal?.type === 'tpsl'}
        onClose={() => { if (!submitting) setModal(null); }}
        title="设置止盈 / 止损"
        subtitle={modal?.type === 'tpsl' ? `${shortSymbol(modal.pos.symbol)} · ${modal.pos.side === 'long' ? '多头' : '空头'} · 标记价格 ${priceOf(modal.pos.symbol, modal.pos.mark_price)}` : ''}
        width={420}
        footer={
          <>
            <button className="btn btn-outline" disabled={submitting} onClick={() => setModal(null)}>取消</button>
            <button className="btn btn-primary px-5" disabled={submitting} onClick={doTpsl}>{submitting && <Loader2 size={15} className="animate-spin" />} 保存设置</button>
          </>
        }
      >
        {modal?.type === 'tpsl' && (
          <div className="space-y-3">
            <div>
              <label className="label">止盈触发价 ({modal.pos.symbol.split('-')[1]})</label>
              <input value={tpVal} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setTpVal(e.target.value)} inputMode="decimal" placeholder={modal.pos.side === 'long' ? '应高于标记价格' : '应低于标记价格'} className="input h-10 num" />
            </div>
            <div>
              <label className="label">止损触发价 ({modal.pos.symbol.split('-')[1]})</label>
              <input value={slVal} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setSlVal(e.target.value)} inputMode="decimal" placeholder={modal.pos.side === 'long' ? '应低于标记价格' : '应高于标记价格'} className="input h-10 num" />
            </div>
            <div className="text-xs text-muted leading-relaxed rounded-lg bg-panel2 border border-line px-3 py-2.5">
              当标记价格触及止盈或止损价格时，系统将以市价自动平掉全部持仓。留空并保存可取消对应的触发条件。
            </div>
          </div>
        )}
      </Modal>

      {/* margin modal */}
      <Modal
        open={modal?.type === 'margin'}
        onClose={() => { if (!submitting) setModal(null); }}
        title="追加保证金"
        subtitle={modal?.type === 'margin' ? `${shortSymbol(modal.pos.symbol)} · 当前保证金 ${formatNumber(modal.pos.margin, 2)} USDT · 强平价 ${priceOf(modal.pos.symbol, modal.pos.liq_price)}` : ''}
        width={400}
        footer={
          <>
            <button className="btn btn-outline" disabled={submitting} onClick={() => setModal(null)}>取消</button>
            <button className="btn btn-primary px-5" disabled={submitting} onClick={doMargin}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认追加</button>
          </>
        }
      >
        {modal?.type === 'margin' && (
          <div className="space-y-3">
            <div>
              <label className="label">追加金额 (USDT)</label>
              <input value={marginVal} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setMarginVal(e.target.value)} inputMode="decimal" placeholder="例如 100" className="input h-10 num" />
              <div className="flex gap-2 mt-2">
                {[50, 100, 500, 1000].map((v) => (
                  <button key={v} onClick={() => setMarginVal(String(v))} className="btn btn-outline btn-sm text-xs num flex-1">{v}</button>
                ))}
              </div>
            </div>
            <div className="text-xs text-muted leading-relaxed rounded-lg bg-panel2 border border-line px-3 py-2.5">
              追加保证金将从{modal.pos.market_type === 'futures' ? '合约账户' : '现货账户'}的可用 USDT 中划入该持仓，降低杠杆并推远强平价。
            </div>
          </div>
        )}
      </Modal>

      {/* cancel all modal */}
      <Modal
        open={modal?.type === 'cancelAll'}
        onClose={() => { if (!submitting) setModal(null); }}
        title="全部撤单"
        subtitle={`即将撤销${onlyCurrent ? ` ${shortSymbol(symbol)} ` : '全部交易对'}的 ${fOpen.length} 笔当前委托，撤销后冻结资金将立即释放。`}
        width={380}
        footer={
          <>
            <button className="btn btn-outline" disabled={submitting} onClick={() => setModal(null)}>再想想</button>
            <button className="btn btn-danger px-5" disabled={submitting} onClick={doCancelAll}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认全部撤单</button>
          </>
        }
      >
        <div className="text-sm text-muted leading-relaxed">撤单后订单状态将变为“已撤销”，未成交部分不再撮合。该操作不可恢复，但可以重新下单。</div>
      </Modal>
    </div>
  );
}
