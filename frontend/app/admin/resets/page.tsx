'use client';

import { useCallback, useEffect, useState } from 'react';
import { Eye, RefreshCw, Search } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { AdminHeader, AdminTable, CsvExportButton, EmptyRow, Field, FilterBar, LoadingRow } from '@/components/admin/AdminKit';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';
import { formatFullTime } from '@/lib/format';

interface ResetRow {
  id: number;
  user_id: number;
  operator: string;
  reason: string;
  snapshot: {
    balances?: { account_type: string; currency: string; available: number; frozen: number }[];
    open_positions?: { symbol: string; market_type: string; side: string; qty: number; entry_price: number; margin: number }[];
    orders_count?: number;
    trades_count?: number;
    ledger_count?: number;
    reset_at?: string;
  };
  created_at: string;
  username?: string;
}

const PAGE_SIZE = 20;

export default function AdminResetsPage() {
  const [rows, setRows] = useState<ResetRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [userInput, setUserInput] = useState('');
  const [userId, setUserId] = useState('');
  const [viewing, setViewing] = useState<ResetRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
      if (userId) qs.set('user_id', userId);
      const res = await api<{ logs: ResetRow[]; total: number }>(`/admin/reset-logs?${qs.toString()}`);
      setRows(res.logs || []);
      setTotal(res.total || 0);
    } catch (e) {
      toast.error('加载重置日志失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
    }
  }, [page, userId]);

  useEffect(() => { load(); }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <AdminHeader
        title="重置日志"
        desc="每次账户重置都会归档重置前的余额与持仓快照，用于审计与问题追溯"
        actions={<CsvExportButton resource="resets" filename="reset_logs.csv" />}
      />

      <FilterBar>
        <Field label="用户 ID" className="w-[100px]">
          <input
            className="input input-sm h-9"
            placeholder="如 2"
            value={userInput}
            onChange={(e) => setUserInput(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => { if (e.key === 'Enter') { setPage(1); setUserId(userInput); } }}
          />
        </Field>
        <button className="btn btn-primary btn-sm h-9" onClick={() => { setPage(1); setUserId(userInput); }}><Search size={13} /> 查询</button>
        <button className="btn btn-ghost btn-sm h-9" onClick={() => { setUserInput(''); setUserId(''); setPage(1); }}>重置</button>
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
            <th>操作人</th>
            <th>原因</th>
            <th>重置前快照摘要</th>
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
        {loading && <LoadingRow colSpan={6} />}
        {!loading && rows.length === 0 && <EmptyRow colSpan={6} text="暂无重置记录" />}
        {!loading && rows.map((r) => (
          <tr key={r.id}>
            <td className="text-muted num whitespace-nowrap">{formatFullTime(r.created_at)}</td>
            <td>
              <div className="text-ink">{r.username || `#${r.user_id}`}</div>
              <div className="text-[10px] text-muted2 num">ID {r.user_id}</div>
            </td>
            <td>
              <span className={`chip text-[10px] ${r.operator === 'self' ? 'border-info/40 text-info bg-info/10' : 'border-accent/40 text-accent bg-accent/10'}`}>
                {r.operator === 'self' ? '用户自助' : r.operator}
              </span>
            </td>
            <td className="text-ink text-sm max-w-[240px] truncate" title={r.reason}>{r.reason}</td>
            <td className="text-xs text-muted">
              余额 {r.snapshot?.balances?.length ?? 0} 项 · 持仓 {r.snapshot?.open_positions?.length ?? 0} 个 · 订单 {r.snapshot?.orders_count ?? 0} · 成交 {r.snapshot?.trades_count ?? 0} · 流水 {r.snapshot?.ledger_count ?? 0}
            </td>
            <td className="text-right">
              <button className="btn btn-ghost btn-sm h-7 px-2 text-xs" onClick={() => setViewing(r)}><Eye size={13} /> 快照</button>
            </td>
          </tr>
        ))}
      </AdminTable>

      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        title="重置前快照"
        subtitle={viewing ? `#${viewing.id} · ${viewing.username || `用户 ${viewing.user_id}`} · ${formatFullTime(viewing.created_at)}` : undefined}
        width={640}
        footer={<button className="btn btn-outline btn-sm h-9" onClick={() => setViewing(null)}>关闭</button>}
      >
        {viewing && (
          <div className="space-y-3">
            <div className="rounded-lg border border-line bg-panel2 p-3 text-xs space-y-1">
              <div className="flex justify-between"><span className="text-muted">操作人</span><span className="text-ink">{viewing.operator}</span></div>
              <div className="flex justify-between"><span className="text-muted">原因</span><span className="text-ink">{viewing.reason}</span></div>
              <div className="flex justify-between"><span className="text-muted">快照时间</span><span className="text-ink num">{viewing.snapshot?.reset_at ? formatFullTime(viewing.snapshot.reset_at) : '-'}</span></div>
            </div>
            <div>
              <div className="text-sm font-semibold text-ink mb-1.5">余额快照（{viewing.snapshot?.balances?.length ?? 0}）</div>
              <div className="panel overflow-hidden">
                <div className="overflow-x-auto scroll-thin max-h-[180px]">
                  <table className="table-vg w-full min-w-[360px]">
                    <thead><tr><th>账户</th><th>币种</th><th className="text-right">可用</th><th className="text-right">冻结</th></tr></thead>
                    <tbody>
                      {(viewing.snapshot?.balances || []).length === 0 && <EmptyRow colSpan={4} text="无余额快照" />}
                      {(viewing.snapshot?.balances || []).map((b, i) => (
                        <tr key={i}>
                          <td>{b.account_type}</td>
                          <td className="text-ink">{b.currency}</td>
                          <td className="text-right num">{b.available}</td>
                          <td className="text-right num text-muted">{b.frozen}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            <div>
              <div className="text-sm font-semibold text-ink mb-1.5">持仓快照（{viewing.snapshot?.open_positions?.length ?? 0}）</div>
              <div className="panel overflow-hidden">
                <div className="overflow-x-auto scroll-thin max-h-[180px]">
                  <table className="table-vg w-full min-w-[420px]">
                    <thead><tr><th>交易对</th><th>市场</th><th>方向</th><th className="text-right">数量</th><th className="text-right">开仓价</th><th className="text-right">保证金</th></tr></thead>
                    <tbody>
                      {(viewing.snapshot?.open_positions || []).length === 0 && <EmptyRow colSpan={6} text="无持仓快照" />}
                      {(viewing.snapshot?.open_positions || []).map((p, i) => (
                        <tr key={i}>
                          <td className="text-ink">{p.symbol}</td>
                          <td>{p.market_type}</td>
                          <td className={p.side === 'long' ? 'text-up' : 'text-down'}>{p.side === 'long' ? '多' : '空'}</td>
                          <td className="text-right num">{p.qty}</td>
                          <td className="text-right num">{p.entry_price}</td>
                          <td className="text-right num">{p.margin}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
