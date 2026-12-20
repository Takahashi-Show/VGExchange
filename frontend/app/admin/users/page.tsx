'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Eye, Loader2, RefreshCw, RotateCcw, Search, SlidersHorizontal,
  Snowflake, Sun, UserCog, Users as UsersIcon,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import {
  AdminHeader, AdminTable, CsvExportButton, EmptyRow, Field, FilterBar, LoadingRow, StatCard,
} from '@/components/admin/AdminKit';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';
import {
  LEDGER_TYPE_LABEL, MARKET_TYPE_LABEL, ORDER_STATUS_STYLE, REASON_LABEL, formatCompact, formatDate,
  formatFullTime, formatNumber, formatPrice, formatSigned, formatTime, formatUSDT, pnlClass, statusLabel,
} from '@/lib/format';
import type { LedgerEntry, Order, Overview, PositionView, Trade, User } from '@/lib/types';

interface AdminUser extends User {
  overview?: { total_asset: number; spot_value: number; futures_equity: number; unrealized_pnl: number; realized_pnl: number; positions: number };
  fee_override?: Record<string, any>;
}

interface UserDetail {
  user: AdminUser;
  overview: Overview;
  balances: { id: number; account_type: string; currency: string; available: number; frozen: number }[];
  positions: PositionView[];
  orders: Order[];
  trades: Trade[];
  ledger: LedgerEntry[];
  reset_logs: { id: number; operator: string; reason: string; snapshot: Record<string, any>; created_at: string }[];
  api_key_count: number;
}

const PAGE_SIZE = 10;
const ACCOUNT_LABEL: Record<string, string> = { spot: '现货账户', futures: '合约账户', funding: '资金账户' };

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'balances' | 'positions' | 'orders' | 'trades' | 'ledger' | 'resets'>('overview');

  const [freezeTarget, setFreezeTarget] = useState<AdminUser | null>(null);
  const [freezeReason, setFreezeReason] = useState('');
  const [freezing, setFreezing] = useState(false);

  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [resetReason, setResetReason] = useState('');
  const [resetting, setResetting] = useState(false);

  const [limitsTarget, setLimitsTarget] = useState<AdminUser | null>(null);
  const [takerPct, setTakerPct] = useState('');
  const [makerPct, setMakerPct] = useState('');
  const [maxLev, setMaxLev] = useState('');
  const [savingLimits, setSavingLimits] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
      if (search) qs.set('search', search);
      if (status) qs.set('status', status);
      const res = await api<{ users: AdminUser[]; total: number }>(`/admin/users?${qs.toString()}`);
      setUsers(res.users || []);
      setTotal(res.total || 0);
    } catch (e) {
      toast.error('加载用户列表失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    load();
  }, [load]);

  const doSearch = () => {
    setPage(1);
    setSearch(searchInput.trim());
  };

  const openDetail = async (u: AdminUser) => {
    setDetailOpen(true);
    setDetailTab('overview');
    setDetail(null);
    setDetailLoading(true);
    try {
      const res = await api<UserDetail>(`/admin/users/${u.id}`);
      setDetail(res);
    } catch (e) {
      toast.error('加载用户详情失败', e instanceof ApiError ? e.message : '请稍后重试');
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const openFreeze = (u: AdminUser) => {
    setFreezeTarget(u);
    setFreezeReason('');
  };

  const doFreeze = async () => {
    if (!freezeTarget) return;
    const frozen = freezeTarget.status !== 'frozen';
    setFreezing(true);
    try {
      const res = await api<{ message: string }>(`/admin/users/${freezeTarget.id}/freeze`, {
        method: 'POST',
        body: { frozen, reason: freezeReason.trim() },
      });
      toast.success(res.message, `用户 ${freezeTarget.username} 状态已更新`);
      setFreezeTarget(null);
      load();
      if (detail?.user.id === freezeTarget.id) {
        setDetail({ ...detail, user: { ...detail.user, status: frozen ? 'frozen' : 'active' } });
      }
    } catch (e) {
      toast.error('操作失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setFreezing(false);
    }
  };

  const doReset = async () => {
    if (!resetTarget) return;
    setResetting(true);
    try {
      const res = await api<{ message: string }>(`/admin/users/${resetTarget.id}/reset`, {
        method: 'POST',
        body: { reason: resetReason.trim() || '管理员重置用户账户' },
      });
      toast.success('账户已重置', res.message);
      setResetTarget(null);
      setResetReason('');
      load();
      if (detail?.user.id === resetTarget.id) openDetail(resetTarget);
    } catch (e) {
      toast.error('重置失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setResetting(false);
    }
  };

  const openLimits = (u: AdminUser) => {
    setLimitsTarget(u);
    const ov = u.fee_override || {};
    setTakerPct(ov.taker != null ? String(Number(ov.taker) * 100) : '');
    setMakerPct(ov.maker != null ? String(Number(ov.maker) * 100) : '');
    setMaxLev(ov.max_leverage != null ? String(ov.max_leverage) : '');
  };

  const saveLimits = async (reset = false) => {
    if (!limitsTarget) return;
    const body: Record<string, any> = {};
    if (reset) {
      body.reset = true;
    } else {
      if (takerPct !== '') {
        const v = Number(takerPct) / 100;
        if (Number.isNaN(v) || v < 0 || v > 0.01) { toast.error('吃单费率需在 0% - 1% 之间'); return; }
        body.taker_fee = v;
      }
      if (makerPct !== '') {
        const v = Number(makerPct) / 100;
        if (Number.isNaN(v) || v < 0 || v > 0.01) { toast.error('挂单费率需在 0% - 1% 之间'); return; }
        body.maker_fee = v;
      }
      if (maxLev !== '') {
        const v = Number(maxLev);
        if (!Number.isInteger(v) || v < 1 || v > 20) { toast.error('杠杆上限需为 1 - 20 的整数'); return; }
        body.max_leverage = v;
      }
      if (Object.keys(body).length === 0) { toast.error('请至少填写一项要覆盖的费率或杠杆'); return; }
    }
    setSavingLimits(true);
    try {
      const res = await api<{ message: string; fee_override: Record<string, any> }>(`/admin/users/${limitsTarget.id}/limits`, {
        method: 'PATCH',
        body,
      });
      toast.success(res.message, reset ? '已恢复为系统默认费率与杠杆' : '自定义费率已生效');
      setUsers((prev) => prev.map((u) => (u.id === limitsTarget.id ? { ...u, fee_override: res.fee_override } : u)));
      if (detail?.user.id === limitsTarget.id) {
        setDetail({ ...detail, user: { ...detail.user, fee_override: res.fee_override } });
      }
      setLimitsTarget(null);
    } catch (e) {
      toast.error('保存失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSavingLimits(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <AdminHeader
        title="用户管理"
        desc="查看用户资产与持仓、冻结异常账户、重置模拟盘账户，以及为单个用户配置专属费率与杠杆上限"
        actions={<CsvExportButton resource="users" filename="users.csv" />}
      />

      <FilterBar>
        <Field label="搜索用户" className="w-[220px]">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              className="input input-sm h-9 pl-8"
              placeholder="用户名 / 邮箱 / 昵称"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') doSearch(); }}
            />
          </div>
        </Field>
        <Field label="账户状态" className="w-[130px]">
          <select className="input input-sm h-9" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">全部</option>
            <option value="active">正常</option>
            <option value="frozen">已冻结</option>
            <option value="deactivated">已注销</option>
          </select>
        </Field>
        <button className="btn btn-primary btn-sm h-9" onClick={doSearch}><Search size={13} /> 查询</button>
        <button
          className="btn btn-ghost btn-sm h-9"
          onClick={() => { setSearchInput(''); setSearch(''); setStatus(''); setPage(1); }}
        >
          重置筛选
        </button>
        <div className="ml-auto flex items-center gap-2 text-xs text-muted">
          <UsersIcon size={14} /> 共 <span className="text-ink num">{total}</span> 位用户
          <button className="btn btn-ghost btn-sm h-8 px-2" onClick={load} title="刷新"><RefreshCw size={13} className={loading ? 'animate-spin' : ''} /></button>
        </div>
      </FilterBar>

      <AdminTable
        head={
          <>
            <th className="w-[54px]">ID</th>
            <th>用户</th>
            <th>状态</th>
            <th className="text-right">总资产 (USDT)</th>
            <th className="text-right">未实现盈亏</th>
            <th className="text-right">持仓</th>
            <th>注册时间</th>
            <th>最近登录</th>
            <th className="text-right">操作</th>
          </>
        }
        footer={
          <div className="flex items-center justify-between gap-3 px-3 py-2.5 border-t border-line text-xs text-muted">
            <span>第 <span className="text-ink num">{page}</span> / {totalPages} 页</span>
            <div className="flex items-center gap-1">
              <button className="btn btn-ghost btn-sm px-1.5" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} /></button>
              <button className="btn btn-ghost btn-sm px-1.5" disabled={page >= totalPages} onClick={() => setPage(page + 1)}><ChevronRight size={14} /></button>
            </div>
          </div>
        }
      >
        {loading && <LoadingRow colSpan={9} />}
        {!loading && users.length === 0 && <EmptyRow colSpan={9} text="没有符合条件的用户" />}
        {!loading && users.map((u) => (
          <tr key={u.id}>
            <td className="num text-muted">#{u.id}</td>
            <td>
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-accent/15 border border-accent/35 text-accent text-xs font-bold flex items-center justify-center shrink-0">
                  {(u.nickname || u.username || 'U').slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="text-ink font-medium flex items-center gap-1.5">
                    {u.nickname || u.username}
                    {u.fee_override && Object.keys(u.fee_override).length > 0 && (
                      <span className="chip text-[10px] border-info/40 text-info bg-info/10">自定义费率</span>
                    )}
                  </div>
                  <div className="text-[11px] text-muted truncate">@{u.username} · {u.email}</div>
                </div>
              </div>
            </td>
            <td>
              <span className={`chip text-[10px] ${u.status === 'active' ? 'border-up/40 text-up bg-up/10' : u.status === 'frozen' ? 'border-down/40 text-down bg-down/10' : 'border-line2 text-muted bg-panel2'}`}>
                {u.status === 'active' ? '正常' : u.status === 'frozen' ? '已冻结' : '已注销'}
              </span>
            </td>
            <td className="text-right num text-ink font-medium">{formatUSDT(u.overview?.total_asset ?? 0)}</td>
            <td className={`text-right num ${pnlClass(u.overview?.unrealized_pnl ?? 0)}`}>{formatSigned(u.overview?.unrealized_pnl ?? 0)}</td>
            <td className="text-right num text-muted">{u.overview?.positions ?? 0}</td>
            <td className="text-muted text-xs whitespace-nowrap">{formatDate(u.created_at)}</td>
            <td className="text-muted text-xs whitespace-nowrap">{u.last_login_at ? formatTime(u.last_login_at, true) : '-'}</td>
            <td>
              <div className="flex items-center justify-end gap-1">
                <button className="btn btn-ghost btn-sm h-7 px-2 text-xs" onClick={() => openDetail(u)} title="查看详情"><Eye size={13} /> 详情</button>
                <button className="btn btn-ghost btn-sm h-7 px-2 text-xs" onClick={() => openLimits(u)} title="费率与杠杆"><SlidersHorizontal size={13} /></button>
                <button className="btn btn-ghost btn-sm h-7 px-2 text-xs" onClick={() => setResetTarget(u)} title="重置账户"><RotateCcw size={13} /></button>
                <button
                  className={`btn btn-ghost btn-sm h-7 px-2 text-xs ${u.status === 'frozen' ? 'text-up' : 'text-down'}`}
                  onClick={() => openFreeze(u)}
                  title={u.status === 'frozen' ? '解冻' : '冻结'}
                >
                  {u.status === 'frozen' ? <Sun size={13} /> : <Snowflake size={13} />}
                </button>
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>

      {/* Detail */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detail ? `用户详情 · ${detail.user.nickname || detail.user.username}` : '用户详情'}
        subtitle={detail ? `@${detail.user.username} · ${detail.user.email} · UID VG${String(detail.user.id).padStart(7, '0')}` : undefined}
        width={960}
        footer={<button className="btn btn-outline btn-sm h-9" onClick={() => setDetailOpen(false)}>关闭</button>}
      >
        {detailLoading || !detail ? (
          <div className="py-16 flex items-center justify-center text-muted gap-2 text-sm"><Loader2 size={16} className="animate-spin" /> 加载中…</div>
        ) : (
          <div>
            <div className="flex flex-wrap gap-1.5 border-b border-line mb-3">
              {([
                ['overview', '概览'], ['balances', '余额'], ['positions', `持仓 (${detail.positions.length})`],
                ['orders', `订单 (${detail.orders.length})`], ['trades', `成交 (${detail.trades.length})`],
                ['ledger', '流水'], ['resets', '重置记录'],
              ] as [typeof detailTab, string][]).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setDetailTab(k)}
                  className={`px-3 py-2 text-sm border-b-2 -mb-px transition-colors ${detailTab === k ? 'border-accent text-accent font-semibold' : 'border-transparent text-muted hover:text-ink'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {detailTab === 'overview' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                  <StatCard label="总资产" value={formatUSDT(detail.overview.total_asset)} sub="USDT 估值" accent="accent" />
                  <StatCard label="现货资产" value={formatUSDT(detail.overview.spot_value)} sub={`可用 ${formatUSDT(detail.overview.available_usdt)}`} />
                  <StatCard label="合约权益" value={formatUSDT(detail.overview.futures_equity)} sub={`占用保证金 ${formatUSDT(detail.overview.margin_used)}`} accent="info" />
                  <StatCard label="未实现盈亏" value={formatSigned(detail.overview.unrealized_pnl)} sub={`已实现 ${formatSigned(detail.overview.realized_pnl)}`} accent={detail.overview.unrealized_pnl >= 0 ? 'up' : 'down'} />
                </div>
                <div className="panel p-3.5 text-xs space-y-1.5">
                  <div className="flex flex-wrap gap-x-6 gap-y-1.5">
                    <span className="text-muted">状态：<span className="text-ink">{detail.user.status === 'active' ? '正常' : detail.user.status === 'frozen' ? '已冻结' : '已注销'}</span></span>
                    <span className="text-muted">KYC：<span className="text-ink">{detail.user.kyc_status === 'verified' ? '已认证' : detail.user.kyc_status === 'pending' ? '审核中' : '未认证'}</span></span>
                    <span className="text-muted">国家/地区：<span className="text-ink">{detail.user.country || '-'}</span></span>
                    <span className="text-muted">手机：<span className="text-ink">{detail.user.phone || '-'}</span></span>
                    <span className="text-muted">注册：<span className="text-ink num">{formatFullTime(detail.user.created_at)}</span></span>
                    <span className="text-muted">最近登录：<span className="text-ink num">{detail.user.last_login_at ? formatFullTime(detail.user.last_login_at) : '-'}</span></span>
                    <span className="text-muted">最近 IP：<span className="text-ink num">{detail.user.last_ip || '-'}</span></span>
                    <span className="text-muted">API Key：<span className="text-ink num">{detail.api_key_count}</span></span>
                  </div>
                  <div className="pt-1.5 border-t border-line text-muted">
                    费率覆盖：{detail.user.fee_override && Object.keys(detail.user.fee_override).length > 0 ? (
                      <span className="text-info num">
                        {detail.user.fee_override.maker != null && `Maker ${(Number(detail.user.fee_override.maker) * 100).toFixed(3)}% `}
                        {detail.user.fee_override.taker != null && `Taker ${(Number(detail.user.fee_override.taker) * 100).toFixed(3)}% `}
                        {detail.user.fee_override.max_leverage != null && `杠杆上限 ${detail.user.fee_override.max_leverage}x`}
                      </span>
                    ) : <span className="text-ink">未设置（使用系统默认）</span>}
                  </div>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button className="btn btn-outline btn-sm h-8" onClick={() => { setDetailOpen(false); openLimits(detail.user); }}><SlidersHorizontal size={13} /> 调整费率 / 杠杆</button>
                  <button className="btn btn-outline btn-sm h-8" onClick={() => { setDetailOpen(false); setResetTarget(detail.user); }}><RotateCcw size={13} /> 重置账户</button>
                  <button
                    className={`btn btn-outline btn-sm h-8 ${detail.user.status === 'frozen' ? 'text-up' : 'text-down'}`}
                    onClick={() => { setDetailOpen(false); openFreeze(detail.user); }}
                  >
                    {detail.user.status === 'frozen' ? <Sun size={13} /> : <Snowflake size={13} />} {detail.user.status === 'frozen' ? '解冻用户' : '冻结用户'}
                  </button>
                </div>
              </div>
            )}

            {detailTab === 'balances' && (
              <div className="panel overflow-hidden">
                <div className="overflow-x-auto scroll-thin max-h-[420px]">
                  <table className="table-vg w-full min-w-[520px]">
                    <thead><tr><th>账户</th><th>币种</th><th className="text-right">可用</th><th className="text-right">冻结</th><th className="text-right">合计</th></tr></thead>
                    <tbody>
                      {detail.balances.length === 0 && <EmptyRow colSpan={5} text="暂无余额" />}
                      {detail.balances.map((b) => (
                        <tr key={b.id}>
                          <td>{ACCOUNT_LABEL[b.account_type] || b.account_type}</td>
                          <td className="font-medium text-ink">{b.currency}</td>
                          <td className="text-right num">{formatNumber(b.available, 6)}</td>
                          <td className="text-right num text-muted">{formatNumber(b.frozen, 6)}</td>
                          <td className="text-right num text-ink">{formatNumber(b.available + b.frozen, 6)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {detailTab === 'positions' && (
              <div className="panel overflow-hidden">
                <div className="overflow-x-auto scroll-thin max-h-[420px]">
                  <table className="table-vg w-full min-w-[720px]">
                    <thead><tr><th>交易对</th><th>类型</th><th>方向</th><th>杠杆</th><th className="text-right">数量</th><th className="text-right">开仓价</th><th className="text-right">标记价</th><th className="text-right">保证金</th><th className="text-right">强平价</th><th className="text-right">未实现盈亏</th><th>状态</th></tr></thead>
                    <tbody>
                      {detail.positions.length === 0 && <EmptyRow colSpan={11} text="暂无持仓" />}
                      {detail.positions.map((p) => (
                        <tr key={p.id}>
                          <td className="text-ink font-medium">{p.symbol}</td>
                          <td>{MARKET_TYPE_LABEL[p.market_type]}</td>
                          <td className={p.side === 'long' ? 'text-up' : 'text-down'}>{p.side === 'long' ? '做多' : '做空'}</td>
                          <td className="num">{p.leverage}x</td>
                          <td className="text-right num">{formatNumber(p.qty, 4)}</td>
                          <td className="text-right num">{formatPrice(p.entry_price)}</td>
                          <td className="text-right num">{formatPrice(p.mark_price)}</td>
                          <td className="text-right num">{formatUSDT(p.margin)}</td>
                          <td className="text-right num">{formatPrice(p.liq_price)}</td>
                          <td className={`text-right num ${pnlClass(p.unrealized_pnl)}`}>{formatSigned(p.unrealized_pnl)}</td>
                          <td><span className={`chip text-[10px] ${p.status === 'open' ? 'border-up/40 text-up bg-up/10' : 'border-line2 text-muted bg-panel2'}`}>{p.status === 'open' ? '持有中' : REASON_LABEL[p.close_reason || ''] || '已平仓'}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {detailTab === 'orders' && (
              <div className="panel overflow-hidden">
                <div className="overflow-x-auto scroll-thin max-h-[420px]">
                  <table className="table-vg w-full min-w-[760px]">
                    <thead><tr><th>时间</th><th>订单号</th><th>交易对</th><th>类型</th><th>方向</th><th className="text-right">价格</th><th className="text-right">数量</th><th className="text-right">已成交</th><th>状态</th></tr></thead>
                    <tbody>
                      {detail.orders.length === 0 && <EmptyRow colSpan={9} text="暂无订单" />}
                      {detail.orders.map((o) => (
                        <tr key={o.id}>
                          <td className="text-muted num whitespace-nowrap">{formatTime(o.created_at, true)}</td>
                          <td className="num text-muted text-xs">{o.order_no}</td>
                          <td className="text-ink font-medium">{o.symbol}</td>
                          <td>{MARKET_TYPE_LABEL[o.market_type]} · {o.order_type === 'limit' ? '限价' : '市价'}</td>
                          <td className={o.side === 'buy' ? 'text-up' : 'text-down'}>{o.side === 'buy' ? '买入' : '卖出'}</td>
                          <td className="text-right num">{o.price != null ? formatPrice(o.price) : '市价'}</td>
                          <td className="text-right num">{formatNumber(o.qty, 4)}</td>
                          <td className="text-right num text-muted">{formatNumber(o.filled_qty, 4)}</td>
                          <td><span className={`chip text-[10px] ${ORDER_STATUS_STYLE[o.status] || ''}`}>{statusLabel(o.status)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {detailTab === 'trades' && (
              <div className="panel overflow-hidden">
                <div className="overflow-x-auto scroll-thin max-h-[420px]">
                  <table className="table-vg w-full min-w-[720px]">
                    <thead><tr><th>时间</th><th>成交号</th><th>交易对</th><th>方向</th><th className="text-right">价格</th><th className="text-right">数量</th><th className="text-right">成交额</th><th className="text-right">手续费</th><th className="text-right">已实现盈亏</th></tr></thead>
                    <tbody>
                      {detail.trades.length === 0 && <EmptyRow colSpan={9} text="暂无成交" />}
                      {detail.trades.map((tr) => (
                        <tr key={tr.id}>
                          <td className="text-muted num whitespace-nowrap">{formatTime(tr.created_at, true)}</td>
                          <td className="num text-muted text-xs">{tr.trade_no}</td>
                          <td className="text-ink font-medium">{tr.symbol}</td>
                          <td className={tr.side === 'buy' ? 'text-up' : 'text-down'}>{tr.side === 'buy' ? '买入' : '卖出'}</td>
                          <td className="text-right num">{formatPrice(tr.price)}</td>
                          <td className="text-right num">{formatNumber(tr.qty, 4)}</td>
                          <td className="text-right num">{formatUSDT(tr.quote_qty)}</td>
                          <td className="text-right num text-muted">{formatNumber(tr.fee, 4)} {tr.fee_currency}</td>
                          <td className={`text-right num ${pnlClass(tr.realized_pnl)}`}>{formatSigned(tr.realized_pnl)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {detailTab === 'ledger' && (
              <div className="panel overflow-hidden">
                <div className="overflow-x-auto scroll-thin max-h-[420px]">
                  <table className="table-vg w-full min-w-[680px]">
                    <thead><tr><th>时间</th><th>账户</th><th>类型</th><th>币种</th><th className="text-right">变动</th><th className="text-right">变动后余额</th><th>备注</th></tr></thead>
                    <tbody>
                      {detail.ledger.length === 0 && <EmptyRow colSpan={7} text="暂无流水" />}
                      {detail.ledger.map((l) => (
                        <tr key={l.id}>
                          <td className="text-muted num whitespace-nowrap">{formatTime(l.created_at, true)}</td>
                          <td>{ACCOUNT_LABEL[l.account_type] || l.account_type}</td>
                          <td>{LEDGER_TYPE_LABEL[l.type] || l.type}</td>
                          <td className="font-medium text-ink">{l.currency}</td>
                          <td className={`text-right num ${l.amount >= 0 ? 'text-up' : 'text-down'}`}>{l.amount >= 0 ? '+' : ''}{formatNumber(l.amount, 6)}</td>
                          <td className="text-right num text-muted">{formatNumber(l.balance_after, 6)}</td>
                          <td className="text-muted text-xs max-w-[220px] truncate" title={l.note}>{l.note || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {detailTab === 'resets' && (
              <div className="panel overflow-hidden">
                <div className="overflow-x-auto scroll-thin max-h-[420px]">
                  <table className="table-vg w-full min-w-[560px]">
                    <thead><tr><th>时间</th><th>操作人</th><th>原因</th><th>重置前快照</th></tr></thead>
                    <tbody>
                      {detail.reset_logs.length === 0 && <EmptyRow colSpan={4} text="暂无重置记录" />}
                      {detail.reset_logs.map((r) => (
                        <tr key={r.id}>
                          <td className="text-muted num whitespace-nowrap">{formatFullTime(r.created_at)}</td>
                          <td>{r.operator}</td>
                          <td className="text-ink">{r.reason}</td>
                          <td className="text-xs text-muted">
                            余额 {r.snapshot?.balances?.length ?? 0} 项 · 持仓 {r.snapshot?.open_positions?.length ?? 0} 个 · 订单 {r.snapshot?.orders_count ?? 0} · 成交 {r.snapshot?.trades_count ?? 0} · 流水 {r.snapshot?.ledger_count ?? 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Freeze */}
      <Modal
        open={!!freezeTarget}
        onClose={() => { if (!freezing) setFreezeTarget(null); }}
        title={freezeTarget?.status === 'frozen' ? '解冻用户' : '冻结用户'}
        subtitle={freezeTarget ? `${freezeTarget.nickname || freezeTarget.username}（@${freezeTarget.username}）` : undefined}
        width={420}
        danger={freezeTarget?.status !== 'frozen'}
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setFreezeTarget(null)} disabled={freezing}>取消</button>
            <button
              className={`btn btn-sm h-9 ${freezeTarget?.status === 'frozen' ? 'btn-primary' : 'btn-danger'}`}
              onClick={doFreeze}
              disabled={freezing}
            >
              {freezing ? <Loader2 size={14} className="animate-spin" /> : freezeTarget?.status === 'frozen' ? <Sun size={14} /> : <Snowflake size={14} />}
              {freezeTarget?.status === 'frozen' ? '确认解冻' : '确认冻结'}
            </button>
          </>
        }
      >
        <p className="text-sm text-muted leading-relaxed">
          {freezeTarget?.status === 'frozen'
            ? '解冻后该用户将恢复正常登录与交易权限。'
            : '冻结后该用户将无法登录、下单或划转资产，已有挂单与持仓不受影响（仍会被动成交与触发风控）。'}
        </p>
        <div className="mt-3">
          <label className="label">操作原因（将记录到操作日志）</label>
          <input className="input h-10" placeholder="例如：异常交易行为核查" value={freezeReason} onChange={(e) => setFreezeReason(e.target.value)} maxLength={80} />
        </div>
      </Modal>

      {/* Reset */}
      <Modal
        open={!!resetTarget}
        onClose={() => { if (!resetting) setResetTarget(null); }}
        title="重置用户账户"
        subtitle={resetTarget ? `${resetTarget.nickname || resetTarget.username}（@${resetTarget.username}）` : undefined}
        width={440}
        danger
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setResetTarget(null)} disabled={resetting}>取消</button>
            <button className="btn btn-danger btn-sm h-9" onClick={doReset} disabled={resetting}>
              {resetting ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} 确认重置
            </button>
          </>
        }
      >
        <div className="rounded-lg border border-down/30 bg-down/10 p-3 text-xs text-ink leading-relaxed">
          将清空该用户的全部订单、成交、持仓、资金流水与余额，并恢复为系统初始本金。重置前状态会归档到重置日志，操作不可撤销。
        </div>
        <div className="mt-3">
          <label className="label">重置原因</label>
          <input className="input h-10" placeholder="管理员重置用户账户" value={resetReason} onChange={(e) => setResetReason(e.target.value)} maxLength={80} />
        </div>
      </Modal>

      {/* Limits */}
      <Modal
        open={!!limitsTarget}
        onClose={() => { if (!savingLimits) setLimitsTarget(null); }}
        title="自定义费率与杠杆上限"
        subtitle={limitsTarget ? `${limitsTarget.nickname || limitsTarget.username}（@${limitsTarget.username}）` : undefined}
        width={460}
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9 mr-auto text-down" onClick={() => saveLimits(true)} disabled={savingLimits}>
              恢复默认
            </button>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setLimitsTarget(null)} disabled={savingLimits}>取消</button>
            <button className="btn btn-primary btn-sm h-9" onClick={() => saveLimits(false)} disabled={savingLimits}>
              {savingLimits ? <Loader2 size={14} className="animate-spin" /> : <UserCog size={14} />} 保存
            </button>
          </>
        }
      >
        <div className="rounded-lg border border-line bg-panel2 p-3 text-xs text-muted leading-relaxed mb-4">
          留空的项保持当前值不变；填写的项将覆盖系统默认值，对该用户的现货、杠杆与合约交易生效（费率单位为百分比，例如 0.08 表示 0.08%）。
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Maker 费率（%）</label>
            <input type="number" step="0.001" min="0" max="1" className="input h-10" placeholder="如 0.08" value={makerPct} onChange={(e) => setMakerPct(e.target.value)} />
          </div>
          <div>
            <label className="label">Taker 费率（%）</label>
            <input type="number" step="0.001" min="0" max="1" className="input h-10" placeholder="如 0.1" value={takerPct} onChange={(e) => setTakerPct(e.target.value)} />
          </div>
        </div>
        <div className="mt-3">
          <label className="label">最大杠杆上限（1 - 20）</label>
          <input type="number" step="1" min="1" max="20" className="input h-10" placeholder="如 10" value={maxLev} onChange={(e) => setMaxLev(e.target.value)} />
        </div>
        <div className="mt-3 text-[11px] text-muted2">
          当前覆盖：{limitsTarget?.fee_override && Object.keys(limitsTarget.fee_override).length > 0 ? JSON.stringify(limitsTarget.fee_override) : '无'}
        </div>
      </Modal>
    </div>
  );
}
