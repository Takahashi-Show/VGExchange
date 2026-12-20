'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { AdminHeader, AdminTable, CsvExportButton, EmptyRow, Field, FilterBar, LoadingRow } from '@/components/admin/AdminKit';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';
import {
  MARKET_TYPE_LABEL, formatNumber, formatPrice, formatSigned, formatTime, formatUSDT, pnlClass,
} from '@/lib/format';
import type { Trade } from '@/lib/types';

const PAGE_SIZE = 20;
const EMPTY = { user_id: '', symbol: '', market_type: '', start: '', end: '' };

export default function AdminTradesPage() {
  const [rows, setRows] = useState<Trade[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
      Object.entries(filters).forEach(([k, v]) => { if (v) qs.set(k, v); });
      const res = await api<{ trades: Trade[]; total: number }>(`/admin/trades?${qs.toString()}`);
      setRows(res.trades || []);
      setTotal(res.total || 0);
    } catch (e) {
      toast.error('加载成交失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => { load(); }, [load]);

  const setD = (k: keyof typeof EMPTY, v: string) => setDraft((p) => ({ ...p, [k]: v }));
  const apply = () => { setPage(1); setFilters({ ...draft }); };
  const reset = () => { setDraft(EMPTY); setFilters(EMPTY); setPage(1); };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const sumQuote = rows.reduce((a, b) => a + b.quote_qty, 0);
  const sumFee = rows.reduce((a, b) => a + b.fee, 0);

  return (
    <div>
      <AdminHeader
        title="成交管理"
        desc="查询全部成交记录，用于核对撮合结果、手续费与已实现盈亏"
        actions={<CsvExportButton resource="trades" filename="trades.csv" params={{ user_id: filters.user_id || undefined }} />}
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

      <div className="flex flex-wrap gap-4 text-xs text-muted mb-2 px-1">
        <span>本页成交额：<span className="text-ink num">{formatUSDT(sumQuote)}</span> USDT</span>
        <span>本页手续费：<span className="text-ink num">{formatNumber(sumFee, 4)}</span></span>
      </div>

      <AdminTable
        head={
          <>
            <th>时间</th>
            <th>用户</th>
            <th>成交号</th>
            <th>交易对</th>
            <th>市场</th>
            <th>方向</th>
            <th className="text-right">成交价</th>
            <th className="text-right">数量</th>
            <th className="text-right">成交额</th>
            <th className="text-right">手续费</th>
            <th className="text-right">已实现盈亏</th>
            <th>角色</th>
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
        {!loading && rows.length === 0 && <EmptyRow colSpan={12} text="没有符合条件的成交记录" />}
        {!loading && rows.map((t) => (
          <tr key={t.id}>
            <td className="text-muted num whitespace-nowrap">{formatTime(t.created_at, true)}</td>
            <td className="text-ink">{t.username || `#${t.user_id}`}</td>
            <td className="num text-muted text-[11px]">{t.trade_no}</td>
            <td className="font-medium text-ink">{t.symbol}</td>
            <td>{MARKET_TYPE_LABEL[t.market_type]}</td>
            <td className={t.side === 'buy' ? 'text-up' : 'text-down'}>{t.side === 'buy' ? '买入' : '卖出'}</td>
            <td className="text-right num">{formatPrice(t.price)}</td>
            <td className="text-right num">{formatNumber(t.qty, 4)}</td>
            <td className="text-right num">{formatUSDT(t.quote_qty)}</td>
            <td className="text-right num text-muted">{formatNumber(t.fee, 4)} {t.fee_currency}</td>
            <td className={`text-right num ${pnlClass(t.realized_pnl)}`}>{formatSigned(t.realized_pnl)}</td>
            <td>
              <span className="chip text-[10px] border-line2 text-muted bg-panel2">{t.role === 'taker' ? 'Taker' : t.role === 'maker' ? 'Maker' : t.role}</span>
            </td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}
