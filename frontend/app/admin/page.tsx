'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity, AlertTriangle, ArrowLeftRight, BarChart3, CheckCircle2, ClipboardList, Coins, Loader2,
  RefreshCw, ShieldAlert, ShieldCheck, Users, Wallet, Zap,
} from 'lucide-react';
import { AdminHeader, AdminTable, EmptyRow, LoadingRow, StatCard } from '@/components/admin/AdminKit';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';
import {
  MARKET_TYPE_LABEL, ORDER_STATUS_STYLE, formatCompact, formatFullTime, formatNumber, formatPrice,
  formatTime, formatUSDT, shortSymbol, statusLabel,
} from '@/lib/format';
import type { MarketStatus, Order, Trade } from '@/lib/types';

interface Stats {
  totals: {
    total_users: number; active_users: number; frozen_users: number; new_users_7d: number;
    orders_total: number; orders_24h: number; open_orders: number; trades_total: number;
    volume_total: number; volume_24h: number; open_positions: number; position_notional: number;
    liquidations: number; ledger_total: number;
  };
  series: { date: string; label: string; volume: number; trades: number; new_users: number }[];
  top_pairs: { symbol: string; volume: number; trades: number }[];
  recent_orders: Order[];
  recent_trades: Trade[];
  system: {
    market: MarketStatus; scheduler: boolean; db: string; server_time: string;
    funding_interval_hours: number; max_leverage: number; initial_capital: number;
  };
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<'risk' | 'funding' | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    try {
      const res = await api<Stats>('/admin/stats');
      setData(res);
    } catch (e) {
      if (!silent) toast.error('加载统计数据失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => load(true), 15000);
    return () => clearInterval(t);
  }, [load]);

  const runRisk = async () => {
    setBusy('risk');
    try {
      const res = await api<{ message: string; actions: number }>('/admin/risk/check', { method: 'POST' });
      toast.success('风控检查完成', res.message);
      load(true);
    } catch (e) {
      toast.error('执行失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setBusy(null);
    }
  };

  const runFunding = async () => {
    setBusy('funding');
    try {
      const res = await api<{ message: string; settled: number }>('/admin/funding/settle', { method: 'POST' });
      toast.success('资金费结算完成', res.message);
      load(true);
    } catch (e) {
      toast.error('执行失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setBusy(null);
    }
  };

  if (loading || !data) {
    return (
      <div>
        <AdminHeader title="仪表盘" desc="平台运营数据与系统运行状态总览" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-[104px] rounded-xl" />)}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mt-3">
          <div className="skeleton h-[260px] rounded-xl" />
          <div className="skeleton h-[260px] rounded-xl" />
        </div>
      </div>
    );
  }

  const t = data.totals;
  const maxVol = Math.max(1, ...data.series.map((s) => s.volume));
  const maxUsers = Math.max(1, ...data.series.map((s) => s.new_users));
  const market = data.system.market;

  return (
    <div>
      <AdminHeader
        title="仪表盘"
        desc="平台运营数据与系统运行状态总览，每 15 秒自动刷新"
        actions={
          <>
            <button className="btn btn-outline btn-sm h-8" onClick={() => load(true)} disabled={refreshing}>
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} /> 刷新
            </button>
            <button className="btn btn-outline btn-sm h-8" onClick={runFunding} disabled={busy !== null}>
              {busy === 'funding' ? <Loader2 size={13} className="animate-spin" /> : <Coins size={13} />} 立即结算资金费
            </button>
            <button className="btn btn-primary btn-sm h-8" onClick={runRisk} disabled={busy !== null}>
              {busy === 'risk' ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />} 执行风控检查
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="用户总数"
          value={t.total_users}
          sub={`活跃 ${t.active_users} · 冻结 ${t.frozen_users} · 7日新增 ${t.new_users_7d}`}
          icon={<Users size={15} />}
          accent="accent"
        />
        <StatCard
          label="累计成交额"
          value={`${formatCompact(t.volume_total)} USDT`}
          sub={`24h ${formatCompact(t.volume_24h)} USDT · 成交 ${t.trades_total} 笔`}
          icon={<BarChart3 size={15} />}
          accent="up"
        />
        <StatCard
          label="订单总数"
          value={t.orders_total}
          sub={`24h 新增 ${t.orders_24h} · 未成交 ${t.open_orders}`}
          icon={<ClipboardList size={15} />}
          accent="info"
        />
        <StatCard
          label="持仓名义价值"
          value={`${formatCompact(t.position_notional)} USDT`}
          sub={`持仓 ${t.open_positions} 个 · 强平 ${t.liquidations} 次 · 流水 ${t.ledger_total} 条`}
          icon={<Activity size={15} />}
          accent={t.liquidations > 0 ? 'down' : 'muted'}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mt-3">
        <div className="panel p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-md font-semibold text-ink">近 7 日成交额</div>
              <div className="text-xs text-muted mt-0.5">单位：USDT（含现货 / 杠杆 / 合约）</div>
            </div>
            <span className="text-xs text-muted">7 日合计 <span className="text-ink num font-medium">{formatCompact(data.series.reduce((a, b) => a + b.volume, 0))}</span></span>
          </div>
          <div className="h-[170px] flex items-end gap-2.5 px-1">
            {data.series.map((s) => (
              <div key={s.date} className="flex-1 flex flex-col items-center justify-end h-full group" title={`${s.date} 成交额 ${formatUSDT(s.volume)} USDT，${s.trades} 笔`}>
                <span className="text-[10px] text-muted2 num mb-1 opacity-0 group-hover:opacity-100 transition-opacity">{s.volume > 0 ? formatCompact(s.volume) : ''}</span>
                <div
                  className="w-full max-w-[34px] rounded-t-[4px] transition-all"
                  style={{
                    height: `${Math.max(s.volume > 0 ? 4 : 1.5, (s.volume / maxVol) * 100)}%`,
                    background: s.volume > 0 ? 'linear-gradient(180deg, var(--accent), color-mix(in srgb, var(--accent) 45%, transparent))' : 'var(--line)',
                  }}
                />
                <span className="text-[10px] text-muted2 num mt-1.5">{s.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-md font-semibold text-ink">近 7 日新增用户</div>
              <div className="text-xs text-muted mt-0.5">按注册日期统计（不含管理员）</div>
            </div>
            <span className="text-xs text-muted">7 日新增 <span className="text-ink num font-medium">{data.series.reduce((a, b) => a + b.new_users, 0)}</span></span>
          </div>
          <div className="h-[170px] flex items-end gap-2.5 px-1">
            {data.series.map((s) => (
              <div key={s.date} className="flex-1 flex flex-col items-center justify-end h-full group" title={`${s.date} 新增用户 ${s.new_users}`}>
                <span className="text-[10px] text-muted2 num mb-1 opacity-0 group-hover:opacity-100 transition-opacity">{s.new_users || ''}</span>
                <div
                  className="w-full max-w-[34px] rounded-t-[4px] transition-all"
                  style={{
                    height: `${Math.max(s.new_users > 0 ? 6 : 1.5, (s.new_users / maxUsers) * 100)}%`,
                    background: s.new_users > 0 ? 'linear-gradient(180deg, var(--info), color-mix(in srgb, var(--info) 40%, transparent))' : 'var(--line)',
                  }}
                />
                <span className="text-[10px] text-muted2 num mt-1.5">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-3 mt-3">
        <div className="panel overflow-hidden">
          <div className="px-4 py-3.5 border-b border-line flex items-center justify-between">
            <div>
              <div className="text-md font-semibold text-ink">热门交易对</div>
              <div className="text-xs text-muted mt-0.5">按累计成交额排序 Top 6</div>
            </div>
            <Link href="/admin/trades" className="text-xs text-accent hover:underline">查看全部成交</Link>
          </div>
          <div className="overflow-x-auto scroll-thin">
            <table className="table-vg w-full min-w-[420px]">
              <thead>
                <tr>
                  <th>交易对</th>
                  <th className="text-right">成交额 (USDT)</th>
                  <th className="text-right">成交笔数</th>
                  <th className="w-[34%]">占比</th>
                </tr>
              </thead>
              <tbody>
                {data.top_pairs.length === 0 && <EmptyRow colSpan={4} text="暂无成交数据" />}
                {data.top_pairs.map((p, i) => {
                  const totalVol = data.top_pairs.reduce((a, b) => a + b.volume, 0) || 1;
                  const pct = (p.volume / totalVol) * 100;
                  return (
                    <tr key={p.symbol}>
                      <td>
                        <div className="flex items-center gap-2">
                          <span className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center ${i === 0 ? 'bg-accent text-accent-ink' : 'bg-panel2 text-muted border border-line'}`}>{i + 1}</span>
                          <span className="font-medium text-ink">{p.symbol}</span>
                        </div>
                      </td>
                      <td className="text-right num">{formatUSDT(p.volume)}</td>
                      <td className="text-right num text-muted">{p.trades}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-panel2 overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--accent)' }} />
                          </div>
                          <span className="text-[11px] text-muted num w-11 text-right">{pct.toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel p-4">
          <div className="text-md font-semibold text-ink mb-3">系统状态</div>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">行情数据源</span>
              <span className="flex items-center gap-1.5">
                {market.degraded ? <AlertTriangle size={13} className="text-accent" /> : <CheckCircle2 size={13} className="text-up" />}
                <span className="text-ink uppercase font-medium">{market.source}</span>
                {market.degraded && <span className="chip text-[10px] border-accent/40 text-accent bg-accent/10">降级</span>}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">行情状态</span>
              <span className="text-ink text-right max-w-[190px] truncate" title={market.message}>{market.message || '正常'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">最近成功推送</span>
              <span className="text-ink num">{market.last_success_at ? formatTime(market.last_success_at, true) : '-'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">轮询间隔</span>
              <span className="text-ink num">{market.poll_seconds}s</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">交易调度器</span>
              <span className={data.system.scheduler ? 'text-up' : 'text-down'}>{data.system.scheduler ? '运行中' : '已关闭'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">数据库</span>
              <span className="text-up flex items-center gap-1"><CheckCircle2 size={13} /> {data.system.db === 'connected' ? '已连接' : data.system.db}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">资金费周期</span>
              <span className="text-ink num">{data.system.funding_interval_hours} 小时</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">最大杠杆</span>
              <span className="text-ink num">{data.system.max_leverage}x</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">初始本金</span>
              <span className="text-ink num">{formatUSDT(data.system.initial_capital, 0)} USDT</span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
              <span className="text-muted">服务器时间</span>
              <span className="text-ink num">{formatFullTime(data.system.server_time)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mt-3">
        <div className="panel overflow-hidden">
          <div className="px-4 py-3.5 border-b border-line flex items-center justify-between">
            <div className="flex items-center gap-2 text-md font-semibold text-ink"><ClipboardList size={15} className="text-accent" /> 最近订单</div>
            <Link href="/admin/orders" className="text-xs text-accent hover:underline">全部订单</Link>
          </div>
          <div className="overflow-x-auto scroll-thin">
            <table className="table-vg w-full min-w-[540px]">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>用户</th>
                  <th>交易对</th>
                  <th>方向 / 类型</th>
                  <th className="text-right">价格</th>
                  <th className="text-right">数量</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_orders.length === 0 && <EmptyRow colSpan={7} text="暂无订单" />}
                {data.recent_orders.map((o) => (
                  <tr key={o.id}>
                    <td className="text-muted num whitespace-nowrap">{formatTime(o.created_at)}</td>
                    <td className="text-ink">{o.username || `#${o.user_id}`}</td>
                    <td>
                      <span className="text-ink font-medium">{o.symbol}</span>
                      <span className="ml-1.5 text-[10px] text-muted2">{MARKET_TYPE_LABEL[o.market_type]}</span>
                    </td>
                    <td>
                      <span className={o.side === 'buy' ? 'text-up' : 'text-down'}>{o.side === 'buy' ? '买入' : '卖出'}</span>
                      <span className="ml-1.5 text-[11px] text-muted">{o.order_type === 'limit' ? '限价' : '市价'}</span>
                    </td>
                    <td className="text-right num">{o.price != null ? formatPrice(o.price, o.symbol === 'BTC-USDT' ? 1 : 4) : '市价'}</td>
                    <td className="text-right num text-muted">{formatNumber(o.qty, 4)}</td>
                    <td><span className={`chip text-[10px] ${ORDER_STATUS_STYLE[o.status] || ''}`}>{statusLabel(o.status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel overflow-hidden">
          <div className="px-4 py-3.5 border-b border-line flex items-center justify-between">
            <div className="flex items-center gap-2 text-md font-semibold text-ink"><ArrowLeftRight size={15} className="text-accent" /> 最近成交</div>
            <Link href="/admin/trades" className="text-xs text-accent hover:underline">全部成交</Link>
          </div>
          <div className="overflow-x-auto scroll-thin">
            <table className="table-vg w-full min-w-[540px]">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>用户</th>
                  <th>交易对</th>
                  <th>方向</th>
                  <th className="text-right">成交价</th>
                  <th className="text-right">数量</th>
                  <th className="text-right">成交额</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_trades.length === 0 && <EmptyRow colSpan={7} text="暂无成交" />}
                {data.recent_trades.map((tr) => (
                  <tr key={tr.id}>
                    <td className="text-muted num whitespace-nowrap">{formatTime(tr.created_at)}</td>
                    <td className="text-ink">{tr.username || `#${tr.user_id}`}</td>
                    <td className="text-ink font-medium">{tr.symbol}</td>
                    <td className={tr.side === 'buy' ? 'text-up' : 'text-down'}>{tr.side === 'buy' ? '买入' : '卖出'}</td>
                    <td className="text-right num">{formatPrice(tr.price)}</td>
                    <td className="text-right num text-muted">{formatNumber(tr.qty, 4)}</td>
                    <td className="text-right num">{formatUSDT(tr.quote_qty)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2 text-[11px] text-muted2">
        <Wallet size={12} /> 小提示：可在「系统配置」中热更新费率、杠杆上限与初始本金；修改 taker/maker 费率会同步更新所有交易对费率。
        <Zap size={12} className="text-accent" />
      </div>
    </div>
  );
}
