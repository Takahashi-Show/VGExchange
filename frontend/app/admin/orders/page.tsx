'use client';

import { useCallback, useEffect, useState } from 'react';
import { Ban, Loader2, RefreshCw, Search } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { AdminHeader, AdminTable, CsvExportButton, EmptyRow, Field, FilterBar, LoadingRow } from '@/components/admin/AdminKit';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';
import {
  MARKET_TYPE_LABEL, ORDER_STATUS_STYLE, formatNumber, formatPrice, formatTime, formatUSDT, statusLabel,
} from '@/lib/format';
import type { Order } from '@/lib/types';

const PAGE_SIZE = 20;
const EMPTY_FILTERS = { user_id: '', symbol: '', market_type: '', status: '', side: '', start: '', end: '' };

export default function AdminOrdersPage() {
  const [rows, setRows] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [canceling, setCanceling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
      Object.entries(filters).forEach(([k, v]) => { if (v) qs.set(k, v); });
      const res = await api<{ orders: Order[]; total: number }>(`/admin/orders?${qs.toString()}`);
      setRows(res.orders || []);
      setTotal(res.total || 0);
    } catch (e) {
      toast.error('加载订单失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => { load(); }, [load]);

  const apply = () => { setPage(1); setFilters({ ...draft }); };
  const reset = () => { setDraft(EMPTY_FILTERS); setFilters(EMPTY_FILTERS); setPage(1); };

  const doCancel = async () => {
    if (!cancelTarget) return;
    setCanceling(true);
    try {
      const res = await api<{ message: string }>(`/admin/orders/${cancelTarget.id}/cancel`, { method: 'POST' });
      toast.success(res.message, `订单 ${cancelTarget.order_no} 已撤销并解冻资金`);
      setCancelTarget(null);
      load();
    } catch (e) {
      toast.error('撤单失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setCanceling(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const setD = (k: keyof typeof EMPTY_FILTERS, v: string) => setDraft((p) => ({ ...p, [k]: v }));

  return (
    <div>
      <AdminHeader
        title="订单管理"
        desc="查询平台全部委托订单，支持按用户、交易对、市场类型、状态、方向与时间筛选，并可撤销异常挂单"
        actions={<CsvExportButton resource="orders" filename="orders.csv" params={{ user_id: filters.user_id || undefined }} />}
      />

      <FilterBar>
        <Field label="用户 ID" className="w-[100px]">
          <input className="input input-sm h-9" placeholder="如 2" value={draft.user_id} onChange={(e) => setD('user_id', e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="交易对" className="w-[120px]">
          <input className="input input-sm h-9" placeholder="BTC-USDT" value={draft.symbol} onChange={(e) => setD('symbol', e.target.value.toUpperCase())} />
        </Field>
        <Field label="市场" className="w-[100px]">
          <select className="input input-sm h-9" value={draft.market_type} onChange={(e) => setD('market_type', e.target.value)}>
            <option value="">全部</option>
            <option value="spot">现货</option>
            <option value="leverage">杠杆</option>
            <option value="futures">合约</option>
          </select>
        </Field>
        <Field label="方向" className="w-[92px]">
          <select className="input input-sm h-9" value={draft.side} onChange={(e) => setD('side', e.target.value)}>
            <option value="">全部</option>
            <option value="buy">买入</option>
            <option value="sell">卖出</option>
          </select>
        </Field>
        <Field label="状态" className="w-[110px]">
          <select className="input input-sm h-9" value={draft.status} onChange={(e) => setD('status', e.target.value)}>
            <option value="">全部</option>
            <option value="open">挂单中</option>
            <option value="partial">部分成交</option>
            <option value="filled">已成交</option>
            <option value="canceled">已撤单</option>
            <option value="expired">已过期</option>
            <option value="rejected">已拒绝</option>
          </select>
        </Field>
        <Field label="开始日期" className="w-[132px]">
          <input type="date" className="input input-sm h-9" value={draft.start} onChange={(e) => setD('start', e.target.value)} />
        </Field>
        <Field label="结束日期" className="w-[132px]">
          <input type="date" className="input input-sm h-9" value={draft.end} onChange={(e) => setD('end', e.target.value)} />
        </Field>
        <button className="btn btn-primary btn-sm h-9" onClick={apply}><Search size={13} /> 查询</button>
        <button className="btn btn-ghost btn-sm h-9" onClick={reset}>重置</button>
        <div className="ml-auto flex items-center gap-2 text-xs text-muted">
          共 <span className="text-ink num">{total}</span> 条
          <button className="btn btn-ghost btn-sm h-8 px-2" onClick={load} title="刷新"><RefreshCw size={13} className={loading ? 'animate-spin' : ''} /></button>
        </div>
      </FilterBar>

      <AdminTable
        head={
          <>
            <th>时间</th>
            <th>用户</th>
            <th>订单号</th>
            <th>交易对</th>
            <th>市场 / 类型</th>
            <th>方向</th>
            <th className="text-right">价格</th>
            <th className="text-right">数量</th>
            <th className="text-right">已成交</th>
            <th className="text-right">成交额</th>
            <th>状态</th>
            <th className="text-right">操作</th>
          </>
        }
        footer={
          <div className="flex items-center justify-between gap-3 px-3 py-2.5 border-t border-line text-xs text-muted">
            <span>第 <span className="text-ink num">{page}</span> / {totalPages} 页</span>
            <div className="flex items-center gap-1">
              <button className="btn btn-ghost btn-sm h-7 px-2" disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</button>
              <button className="btn btn-ghost btn-sm h-7 px-2" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>下一页</button>
            </div>
          </div>
        }
      >
        {loading && <LoadingRow colSpan={12} />}
        {!loading && rows.length === 0 && <EmptyRow colSpan={12} text="没有符合条件的订单" />}
        {!loading && rows.map((o) => (
          <tr key={o.id}>
            <td className="text-muted num whitespace-nowrap">{formatTime(o.created_at, true)}</td>
            <td>
              <div className="text-ink">{o.username || `#${o.user_id}`}</div>
              <div className="text-[10px] text-muted2 num">ID {o.user_id}</div>
            </td>
            <td className="num text-muted text-[11px]">{o.order_no}</td>
            <td className="font-medium text-ink">{o.symbol}</td>
            <td>
              <div className="text-xs text-ink">{MARKET_TYPE_LABEL[o.market_type]}</div>
              <div className="text-[10px] text-muted2">{o.order_type === 'limit' ? '限价' : '市价'}{o.leverage > 1 ? ` · ${o.leverage}x` : ''}</div>
            </td>
            <td className={o.side === 'buy' ? 'text-up' : 'text-down'}>{o.side === 'buy' ? '买入' : '卖出'}</td>
            <td className="text-right num">{o.price != null ? formatPrice(o.price) : '市价'}</td>
            <td className="text-right num">{formatNumber(o.qty, 4)}</td>
            <td className="text-right num text-muted">{formatNumber(o.filled_qty, 4)}</td>
            <td className="text-right num">{formatUSDT((o.avg_price ?? o.price ?? 0) * o.filled_qty)}</td>
            <td>
              <span className={`chip text-[10px] ${ORDER_STATUS_STYLE[o.status] || ''}`}>{statusLabel(o.status)}</span>
              {o.reject_reason && <div className="text-[10px] text-down mt-0.5 max-w-[120px] truncate" title={o.reject_reason}>{o.reject_reason}</div>}
            </td>
            <td className="text-right">
              {o.status === 'open' || o.status === 'partial' ? (
                <button className="btn btn-ghost btn-sm h-7 px-2 text-xs text-down" onClick={() => setCancelTarget(o)}>
                  <Ban size={13} /> 撤单
                </button>
              ) : (
                <span className="text-muted2 text-xs">-</span>
              )}
            </td>
          </tr>
        ))}
      </AdminTable>

      <Modal
        open={!!cancelTarget}
        onClose={() => { if (!canceling) setCancelTarget(null); }}
        title="强制撤销订单"
        subtitle={cancelTarget ? `${cancelTarget.order_no} · ${cancelTarget.symbol}` : undefined}
        width={420}
        danger
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setCancelTarget(null)} disabled={canceling}>取消</button>
            <button className="btn btn-danger btn-sm h-9" onClick={doCancel} disabled={canceling}>
              {canceling ? <Loader2 size={14} className="animate-spin" /> : <Ban size={14} />} 确认撤单
            </button>
          </>
        }
      >
        <p className="text-sm text-muted leading-relaxed">
          撤销后将按正常撤单流程解冻用户被占用的资金或资产，并记录一条管理员操作日志。
        </p>
        {cancelTarget && (
          <div className="mt-3 rounded-lg border border-line bg-panel2 p-3 text-xs space-y-1">
            <div className="flex justify-between"><span className="text-muted">用户</span><span className="text-ink">{cancelTarget.username || `#${cancelTarget.user_id}`}</span></div>
            <div className="flex justify-between"><span className="text-muted">方向 / 类型</span><span className={cancelTarget.side === 'buy' ? 'text-up' : 'text-down'}>{cancelTarget.side === 'buy' ? '买入' : '卖出'} · {cancelTarget.order_type === 'limit' ? '限价' : '市价'}</span></div>
            <div className="flex justify-between"><span className="text-muted">价格 / 数量</span><span className="text-ink num">{cancelTarget.price != null ? formatPrice(cancelTarget.price) : '市价'} × {formatNumber(cancelTarget.qty, 4)}</span></div>
            <div className="flex justify-between"><span className="text-muted">已成交</span><span className="text-ink num">{formatNumber(cancelTarget.filled_qty, 4)}</span></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
