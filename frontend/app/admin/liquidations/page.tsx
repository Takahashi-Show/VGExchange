'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { AdminHeader, AdminTable, CsvExportButton, EmptyRow, Field, FilterBar, LoadingRow } from '@/components/admin/AdminKit';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';
import { MARKET_TYPE_LABEL, REASON_LABEL, formatNumber, formatPrice, formatTime, formatUSDT } from '@/lib/format';

interface LiquidationRow {
  id: number;
  user_id: number;
  position_id: number | null;
  symbol: string;
  market_type: string;
  side: string;
  qty: string | number;
  price: string | number;
  margin: string | number;
  loss: string | number;
  reason: string;
  created_at: string;
  username?: string;
}

const PAGE_SIZE = 20;

export default function AdminLiquidationsPage() {
  const [rows, setRows] = useState<LiquidationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [userInput, setUserInput] = useState('');
  const [userId, setUserId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
      if (userId) qs.set('user_id', userId);
      const res = await api<{ liquidations: LiquidationRow[]; total: number }>(`/admin/liquidations?${qs.toString()}`);
      setRows(res.liquidations || []);
      setTotal(res.total || 0);
    } catch (e) {
      toast.error('加载强平记录失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
    }
  }, [page, userId]);

  useEffect(() => { load(); }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const totalLoss = rows.reduce((a, b) => a + Number(b.loss || 0), 0);

  return (
    <div>
      <AdminHeader
        title="强平记录"
        desc="记录所有因保证金率不足而触发的强制平仓事件，包括强平价格、损失金额与触发原因"
        actions={<CsvExportButton resource="liquidations" filename="liquidations.csv" />}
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
          共 <span className="text-ink num">{total}</span> 条 · 本页损失 <span className="text-down num">{formatUSDT(totalLoss)}</span> USDT
          <button className="btn btn-ghost btn-sm h-8 px-2" onClick={load} title="刷新"><RefreshCw size={13} className={loading ? 'animate-spin' : ''} /></button>
        </div>
      </FilterBar>

      <AdminTable
        head={
          <>
            <th>时间</th>
            <th>用户</th>
            <th>交易对</th>
            <th>市场</th>
            <th>方向</th>
            <th className="text-right">数量</th>
            <th className="text-right">强平价格</th>
            <th className="text-right">保证金</th>
            <th className="text-right">损失</th>
            <th>原因</th>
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
        {loading && <LoadingRow colSpan={10} />}
        {!loading && rows.length === 0 && <EmptyRow colSpan={10} text="暂无强平记录" />}
        {!loading && rows.map((l) => (
          <tr key={l.id}>
            <td className="text-muted num whitespace-nowrap">{formatTime(l.created_at, true)}</td>
            <td>
              <div className="text-ink">{l.username || `#${l.user_id}`}</div>
              <div className="text-[10px] text-muted2 num">ID {l.user_id}</div>
            </td>
            <td className="font-medium text-ink">{l.symbol}</td>
            <td>{MARKET_TYPE_LABEL[l.market_type] || l.market_type}</td>
            <td className={l.side === 'long' ? 'text-up' : 'text-down'}>{l.side === 'long' ? '多仓' : '空仓'}</td>
            <td className="text-right num">{formatNumber(Number(l.qty), 4)}</td>
            <td className="text-right num">{formatPrice(Number(l.price))}</td>
            <td className="text-right num">{formatUSDT(Number(l.margin))}</td>
            <td className="text-right num text-down">-{formatNumber(Math.abs(Number(l.loss)), 2)}</td>
            <td>
              <span className="chip text-[10px] border-down/40 text-down bg-down/10 inline-flex items-center gap-1">
                <ShieldAlert size={10} /> {REASON_LABEL[l.reason] || l.reason || '强制平仓'}
              </span>
            </td>
          </tr>
        ))}
      </AdminTable>
    </div>
  );
}
