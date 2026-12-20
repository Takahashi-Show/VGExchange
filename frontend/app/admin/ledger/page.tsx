'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { AdminHeader, AdminTable, CsvExportButton, EmptyRow, Field, FilterBar, LoadingRow } from '@/components/admin/AdminKit';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';
import { LEDGER_TYPE_LABEL, formatNumber, formatTime } from '@/lib/format';
import type { LedgerEntry } from '@/lib/types';

const PAGE_SIZE = 20;
const EMPTY = { user_id: '', account_type: '', type: '', currency: '', start: '', end: '' };
const ACCOUNT_LABEL: Record<string, string> = { spot: '现货', futures: '合约', funding: '资金' };

export default function AdminLedgerPage() {
  const [rows, setRows] = useState<LedgerEntry[]>([]);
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
      const res = await api<{ ledger: LedgerEntry[]; total: number }>(`/admin/ledger?${qs.toString()}`);
      setRows(res.ledger || []);
      setTotal(res.total || 0);
    } catch (e) {
      toast.error('加载流水失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  useEffect(() => { load(); }, [load]);

  const setD = (k: keyof typeof EMPTY, v: string) => setDraft((p) => ({ ...p, [k]: v }));
  const apply = () => { setPage(1); setFilters({ ...draft }); };
  const reset = () => { setDraft(EMPTY); setFilters(EMPTY); setPage(1); };
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <AdminHeader
        title="流水审计"
        desc="平台全部资金变动明细，每一笔余额变化均对应一条不可篡改的资金流水，便于账务核对"
        actions={<CsvExportButton resource="ledger" filename="ledger.csv" params={{ user_id: filters.user_id || undefined, start: filters.start || undefined, end: filters.end || undefined }} />}
      />

      <FilterBar>
        <Field label="用户 ID" className="w-[100px]">
          <input className="input input-sm h-9" placeholder="如 2" value={draft.user_id} onChange={(e) => setD('user_id', e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="账户" className="w-[100px]">
          <select className="input input-sm h-9" value={draft.account_type} onChange={(e) => setD('account_type', e.target.value)}>
            <option value="">全部</option>
            <option value="spot">现货</option>
            <option value="futures">合约</option>
            <option value="funding">资金</option>
          </select>
        </Field>
        <Field label="流水类型" className="w-[150px]">
          <select className="input input-sm h-9" value={draft.type} onChange={(e) => setD('type', e.target.value)}>
            <option value="">全部</option>
            {Object.entries(LEDGER_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="币种" className="w-[96px]">
          <input className="input input-sm h-9" placeholder="USDT" value={draft.currency} onChange={(e) => setD('currency', e.target.value.toUpperCase())} />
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
            <th>账户</th>
            <th>类型</th>
            <th>币种</th>
            <th className="text-right">变动金额</th>
            <th className="text-right">变动后余额</th>
            <th>关联单号</th>
            <th>备注</th>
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
        {loading && <LoadingRow colSpan={9} />}
        {!loading && rows.length === 0 && <EmptyRow colSpan={9} text="没有符合条件的流水记录" />}
        {!loading && rows.map((l) => (
          <tr key={l.id}>
            <td className="text-muted num whitespace-nowrap">{formatTime(l.created_at, true)}</td>
            <td>
              <div className="text-ink">{l.username || `#${l.user_id}`}</div>
              <div className="text-[10px] text-muted2 num">ID {l.user_id}</div>
            </td>
            <td>{ACCOUNT_LABEL[l.account_type] || l.account_type}</td>
            <td>
              <span className="chip text-[10px] border-line2 text-muted bg-panel2">{LEDGER_TYPE_LABEL[l.type] || l.type}</span>
            </td>
            <td className="font-medium text-ink">{l.currency}</td>
            <td className={`text-right num ${l.amount >= 0 ? 'text-up' : 'text-down'}`}>{l.amount >= 0 ? '+' : ''}{formatNumber(l.amount, 6)}</td>
            <td className="text-right num text-muted">{formatNumber(l.balance_after, 6)}</td>
            <td className="num text-[11px] text-muted max-w-[160px] truncate" title={l.ref_id || ''}>{l.ref_id || '-'}</td>
            <td className="text-muted text-xs max-w-[220px] truncate" title={l.note}>{l.note || '-'}</td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}
