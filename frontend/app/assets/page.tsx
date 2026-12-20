'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, ChevronRight, Eye, EyeOff,
  Loader2, Plus, RefreshCw, RotateCcw, Wallet,
} from 'lucide-react';
import CoinIcon, { coinColor } from '@/components/ui/CoinIcon';
import Modal from '@/components/ui/Modal';
import Pagination from '@/components/ui/Pagination';
import { EmptyState, Skeleton, TableSkeleton } from '@/components/ui/Bits';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/store/auth';
import { useMarketStore, FALLBACK_CONFIG } from '@/lib/store/market';
import { toast } from '@/lib/store/toast';
import {
  LEDGER_TYPE_LABEL, formatCompact, formatNumber, formatPct, formatQty, formatSigned, formatTime, pnlClass, shortSymbol,
} from '@/lib/format';
import type { LedgerEntry, Overview } from '@/lib/types';

const ACCOUNT_LABEL: Record<string, string> = { spot: '现货账户', futures: '合约账户', funding: '资金账户' };
const TRANSFER_COINS = ['USDT', 'USDC', 'BTC', 'ETH', 'BNB', 'TRX', 'SOL', 'DOGE'];
const LEDGER_TYPES = ['initial_bonus', 'reset_bonus', 'deposit', 'trade_buy', 'trade_sell', 'realized_pnl', 'funding_fee', 'fee', 'margin_lock', 'margin_release', 'margin_add', 'transfer_in', 'transfer_out'];
const PAGE_SIZE = 12;

export default function AssetsPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const config = useMarketStore((s) => s.config) || FALLBACK_CONFIG;

  const [overview, setOverview] = useState<Overview | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerAccount, setLedgerAccount] = useState('');
  const [ledgerType, setLedgerType] = useState('');
  const [ledgerLoading, setLedgerLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [accountTab, setAccountTab] = useState<'spot' | 'futures' | 'funding'>('spot');
  const [hidden, setHidden] = useState(false);

  const [transferOpen, setTransferOpen] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [trFrom, setTrFrom] = useState('spot');
  const [trTo, setTrTo] = useState('futures');
  const [trCurrency, setTrCurrency] = useState('USDT');
  const [trAmount, setTrAmount] = useState('');
  const [depCurrency, setDepCurrency] = useState('USDT');
  const [depAmount, setDepAmount] = useState('');
  const [depNetwork, setDepNetwork] = useState('TRC20');
  const [resetConfirm, setResetConfirm] = useState('');

  const loadOverview = useCallback(async () => {
    if (!useAuthStore.getState().user) return;
    try {
      const ov = await api<Overview>('/trade/overview');
      setOverview(ov);
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLedger = useCallback(async () => {
    if (!useAuthStore.getState().user) return;
    setLedgerLoading(true);
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((ledgerPage - 1) * PAGE_SIZE) });
      if (ledgerAccount) params.set('account_type', ledgerAccount);
      if (ledgerType) params.set('type', ledgerType);
      const res = await api<{ ledger: LedgerEntry[]; total: number }>(`/trade/ledger?${params.toString()}`);
      setLedger(res.ledger || []);
      setLedgerTotal(res.total || 0);
    } catch {
      /* ignore */
    } finally {
      setLedgerLoading(false);
    }
  }, [ledgerPage, ledgerAccount, ledgerType]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      setLoading(false);
      setLedgerLoading(false);
      return;
    }
    loadOverview();
    const t = setInterval(loadOverview, 8000);
    return () => clearInterval(t);
  }, [ready, user, loadOverview]);

  useEffect(() => {
    if (ready && user) loadLedger();
  }, [ready, user, loadLedger]);

  const acct = overview?.accounts[accountTab];

  const distribution = useMemo(() => {
    if (!overview) return [] as { currency: string; value: number; pct: number; color: string }[];
    const map: Record<string, number> = {};
    (Object.keys(overview.accounts) as ('spot' | 'futures' | 'funding')[]).forEach((k) => {
      overview.accounts[k].balances.forEach((b) => {
        map[b.currency] = (map[b.currency] || 0) + b.value_usdt;
      });
    });
    // futures equity adjustment: unrealized PnL / margin already represented by wallet + margin; include upnl in USDT slice
    const total = Object.values(map).reduce((s, v) => s + v, 0);
    const entries = Object.entries(map).map(([currency, value]) => ({ currency, value, pct: total > 0 ? (value / total) * 100 : 0, color: coinColor(currency) })).sort((a, b) => b.value - a.value);
    if (entries.length > 7) {
      const top = entries.slice(0, 6);
      const rest = entries.slice(6).reduce((s, e) => s + e.value, 0);
      top.push({ currency: '其他', value: rest, pct: total > 0 ? (rest / total) * 100 : 0, color: '#6b7280' });
      return top;
    }
    return entries;
  }, [overview]);

  const openTransfer = (from?: string, currency?: string) => {
    if (from) {
      setTrFrom(from);
      setTrTo(from === 'spot' ? 'futures' : 'spot');
    }
    if (currency && TRANSFER_COINS.includes(currency)) setTrCurrency(currency);
    setTrAmount('');
    setTransferOpen(true);
  };

  const sourceAvailable = useMemo(() => {
    if (!overview) return 0;
    const b = overview.accounts[trFrom as 'spot' | 'futures' | 'funding']?.balances.find((x) => x.currency === trCurrency);
    return b?.available || 0;
  }, [overview, trFrom, trCurrency]);

  const doTransfer = async () => {
    const amt = parseFloat(trAmount);
    if (!(amt > 0)) {
      toast.error('请输入有效的划转金额');
      return;
    }
    if (trFrom === trTo) {
      toast.error('转出与转入账户不能相同');
      return;
    }
    if (amt > sourceAvailable + 1e-9) {
      toast.error('可用余额不足', `${ACCOUNT_LABEL[trFrom]} ${trCurrency} 可用 ${formatQty(sourceAvailable)}`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await api<{ message: string }>('/account/transfer', { method: 'POST', body: { from_account: trFrom, to_account: trTo, currency: trCurrency, amount: amt } });
      toast.success('划转成功', res.message);
      setTransferOpen(false);
      await loadOverview();
      await loadLedger();
    } catch (e) {
      toast.error('划转失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const doDeposit = async () => {
    const amt = parseFloat(depAmount);
    if (!(amt > 0)) {
      toast.error('请输入有效的充值数量');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api<{ message: string }>('/account/deposit', { method: 'POST', body: { currency: depCurrency, amount: amt, network: depNetwork } });
      toast.success('模拟充值成功', res.message);
      setDepositOpen(false);
      setDepAmount('');
      await loadOverview();
      await loadLedger();
    } catch (e) {
      toast.error('模拟充值失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const doReset = async () => {
    if (resetConfirm.trim().toUpperCase() !== 'RESET') return;
    setSubmitting(true);
    try {
      const res = await api<{ message: string }>('/account/reset', { method: 'POST', body: { confirm: 'RESET' } });
      toast.success('账户已重置', res.message);
      setResetOpen(false);
      setResetConfirm('');
      setLedgerPage(1);
      await loadOverview();
      await loadLedger();
    } catch (e) {
      toast.error('重置失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  if (!ready || (user && loading && !overview)) {
    return (
      <div className="max-w-[1400px] mx-auto px-4 py-6 space-y-4">
        <Skeleton className="h-8 w-40" />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4"><Skeleton className="h-56 xl:col-span-2" /><Skeleton className="h-56" /></div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-[560px] mx-auto px-4 py-24">
        <div className="panel p-8 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-accent/15 border border-accent/25 flex items-center justify-center text-accent mb-4"><Wallet size={26} /></div>
          <h1 className="text-xl font-bold">登录后查看您的资产</h1>
          <p className="text-md text-muted mt-2 leading-relaxed">登录即可查看总资产折合、各币种余额、盈亏统计、资产分布与完整资金流水。新用户注册即送 100,000 USDT 虚拟本金。</p>
          <div className="flex items-center justify-center gap-3 mt-6">
            <button className="btn btn-primary px-6" onClick={() => router.push('/login')}>立即登录</button>
            <button className="btn btn-outline px-6" onClick={() => router.push('/register')}>注册新账户</button>
          </div>
        </div>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="max-w-[1400px] mx-auto px-4 py-10 text-center text-muted">
        资产数据加载失败，<button className="link" onClick={loadOverview}>点击重试</button>
      </div>
    );
  }

  const mask = (text: string) => (hidden ? '••••••' : text);
  const donutC = 2 * Math.PI * 54;
  let offsetAcc = 0;

  return (
    <div className="max-w-[1480px] mx-auto px-3 sm:px-5 py-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">资产</h1>
          <p className="text-md text-muted mt-0.5">总览您的虚拟资产、账户余额、盈亏与资金流水</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button className="btn btn-outline h-9 text-sm" onClick={() => openTransfer()}><ArrowLeftRight size={14} /> 划转</button>
          {config.allow_virtual_deposit && (
            <button className="btn btn-outline h-9 text-sm" onClick={() => { setDepAmount(''); setDepositOpen(true); }}><Plus size={14} /> 模拟充值</button>
          )}
          <button className="btn btn-danger h-9 text-sm" onClick={() => { setResetConfirm(''); setResetOpen(true); }}><RotateCcw size={14} /> 重置账户</button>
          <button className="btn btn-ghost h-9 w-9 px-0" onClick={loadOverview} title="刷新资产"><RefreshCw size={15} /></button>
        </div>
      </div>

      {config.site_announcement && (
        <div className="mb-4 rounded-lg border border-accent/20 bg-accent/8 px-4 py-2.5 text-sm text-accent flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" /> {config.site_announcement}
        </div>
      )}

      {/* top overview */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-4">
        <div className="xl:col-span-2 panel p-5 relative overflow-hidden">
          <div className="absolute -right-16 -top-20 w-[300px] h-[300px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(252,213,53,0.10) 0%, transparent 65%)' }} />
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted flex items-center gap-1.5">总资产折合 (USDT) <button onClick={() => setHidden((v) => !v)} className="text-muted2 hover:text-ink" title="隐藏/显示金额">{hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button></span>
            <span className="text-xs text-muted2">初始本金 {formatNumber(overview.initial_capital, 0)} USDT</span>
          </div>
          <div className="text-[36px] leading-tight font-bold num tracking-tight mt-2">{mask(formatNumber(overview.total_asset, 2))} <span className="text-lg font-medium text-muted">USDT</span></div>
          <div className="flex items-center gap-3 mt-2 flex-wrap">
            <span className="text-sm text-muted num">≈ ${mask(formatNumber(overview.total_asset, 2))} USD</span>
            <span className={`inline-flex items-center gap-1 h-6 px-2 rounded text-xs font-medium num ${overview.cumulative_pnl >= 0 ? 'text-up bg-up-soft' : 'text-down bg-down-soft'}`}>
              累计 {mask(`${formatSigned(overview.cumulative_pnl, 2)} (${formatPct(overview.cumulative_pnl_pct)})`)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-line">
            <div><div className="text-xs text-muted">现货账户</div><div className="text-md font-semibold num mt-1">{mask(formatNumber(overview.spot_value, 2))}</div></div>
            <div><div className="text-xs text-muted">合约账户权益</div><div className="text-md font-semibold num mt-1">{mask(formatNumber(overview.futures_equity, 2))}</div></div>
            <div><div className="text-xs text-muted">资金账户</div><div className="text-md font-semibold num mt-1">{mask(formatNumber(overview.funding_value, 2))}</div></div>
            <div><div className="text-xs text-muted">可用 USDT</div><div className="text-md font-semibold num mt-1">{mask(formatNumber(overview.available_usdt, 2))}</div></div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="panel p-4">
            <div className="text-sm text-muted">今日盈亏</div>
            <div className={`text-[22px] font-bold num mt-1.5 ${pnlClass(overview.today_pnl)}`}>{mask(formatSigned(overview.today_pnl, 2))}</div>
            <div className="text-xs text-muted mt-1">已实现 {mask(formatSigned(overview.today_realized_pnl, 2))} · 含未实现</div>
          </div>
          <div className="panel p-4">
            <div className="text-sm text-muted">累计盈亏</div>
            <div className={`text-[22px] font-bold num mt-1.5 ${pnlClass(overview.cumulative_pnl)}`}>{mask(formatSigned(overview.cumulative_pnl, 2))}</div>
            <div className="text-xs text-muted mt-1 num">{formatPct(overview.cumulative_pnl_pct)} · 相对初始本金</div>
          </div>
          <div className="panel p-4">
            <div className="text-sm text-muted">未实现盈亏</div>
            <div className={`text-[22px] font-bold num mt-1.5 ${pnlClass(overview.unrealized_pnl)}`}>{mask(formatSigned(overview.unrealized_pnl, 2))}</div>
            <div className="text-xs text-muted mt-1">持仓保证金占用 {mask(formatNumber(overview.margin_used, 2))}</div>
          </div>
          <div className="panel p-4">
            <div className="text-sm text-muted">已实现盈亏 (净)</div>
            <div className={`text-[22px] font-bold num mt-1.5 ${pnlClass(overview.realized_pnl)}`}>{mask(formatSigned(overview.realized_pnl, 2))}</div>
            <div className="text-xs text-muted mt-1">含资金费与手续费 · 当前持仓 {overview.positions.length} 个</div>
          </div>
        </div>
      </div>

      {/* accounts + distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-4 mb-4 items-start">
        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 border-b border-line overflow-x-auto no-scrollbar">
            <div className="flex items-center h-11">
              {(['spot', 'futures', 'funding'] as const).map((k) => (
                <button key={k} onClick={() => setAccountTab(k)} className={`tab h-full ${accountTab === k ? 'tab-active' : ''}`}>
                  {ACCOUNT_LABEL[k]}
                  <span className="text-xs num text-muted2 ml-1">{formatCompact(overview.accounts[k].value_usdt)}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button className="btn btn-outline btn-sm h-7 text-xs" onClick={() => openTransfer(accountTab)}><ArrowLeftRight size={12} /> 划转</button>
              {config.allow_virtual_deposit && <button className="btn btn-ghost btn-sm h-7 text-xs" onClick={() => { setDepAmount(''); setDepositOpen(true); }}><Plus size={12} /> 充值</button>}
            </div>
          </div>
          {accountTab === 'futures' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-4 py-3 border-b border-line bg-panel2/40 text-sm">
              <div><div className="text-xs text-muted">钱包余额</div><div className="num text-ink mt-0.5">{formatNumber(acct?.wallet_balance || 0, 2)}</div></div>
              <div><div className="text-xs text-muted">未实现盈亏</div><div className={`num mt-0.5 ${pnlClass(acct?.unrealized_pnl || 0)}`}>{formatSigned(acct?.unrealized_pnl || 0, 2)}</div></div>
              <div><div className="text-xs text-muted">保证金占用</div><div className="num text-ink mt-0.5">{formatNumber(acct?.margin_used || 0, 2)}</div></div>
              <div><div className="text-xs text-muted">可用余额</div><div className="num text-accent mt-0.5">{formatNumber(acct?.available || 0, 2)}</div></div>
            </div>
          )}
          {!acct || acct.balances.length === 0 ? (
            <EmptyState icon={<Wallet size={30} />} title={`${ACCOUNT_LABEL[accountTab]}暂无资产`} description={accountTab === 'futures' ? '从现货账户划转 USDT 至合约账户后即可开始合约交易。' : '通过划转或模拟充值存入资产。'} action={<button className="btn btn-outline btn-sm" onClick={() => openTransfer(accountTab)}>立即划转</button>} className="py-10" />
          ) : (
            <div className="overflow-x-auto scroll-thin">
              <table className="table-vg min-w-[620px]">
                <thead>
                  <tr><th>币种</th><th className="text-right">可用</th><th className="text-right">冻结</th><th className="text-right">折合 USDT</th><th className="text-right">操作</th></tr>
                </thead>
                <tbody>
                  {acct.balances.map((b) => (
                    <tr key={b.currency}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <CoinIcon code={b.currency} size={26} />
                          <div>
                            <div className="font-semibold text-md">{b.currency}</div>
                            <div className="text-xs text-muted">≈ ${formatNumber(b.price_usdt, b.price_usdt >= 100 ? 2 : 4)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="text-right num">{mask(formatQty(b.available))}</td>
                      <td className="text-right num text-muted">{mask(formatQty(b.frozen))}</td>
                      <td className="text-right num">{mask(formatNumber(b.value_usdt, 2))}</td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          {accountTab === 'spot' && b.currency !== 'USDT' && b.currency !== 'USDC' && (
                            <Link href={`/trade/${b.currency}-USDT`} className="btn btn-ghost btn-sm h-7 px-2 text-xs text-accent">交易</Link>
                          )}
                          <button className="btn btn-outline btn-sm h-7 px-2 text-xs" onClick={() => openTransfer(accountTab, b.currency)}>划转</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {accountTab === 'spot' && (
            <div className="px-4 py-2.5 border-t border-line text-xs text-muted flex items-center gap-2">
              <AlertTriangle size={13} className="text-muted2" /> 现货账户同时用作杠杆交易的保证金账户；杠杆开仓会冻结相应保证金。
            </div>
          )}
        </div>

        {/* distribution */}
        <div className="panel p-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-md font-semibold">资产分布</h2>
            <span className="text-xs text-muted2">按折合 USDT</span>
          </div>
          {distribution.length === 0 ? (
            <EmptyState title="暂无资产分布" className="py-8" />
          ) : (
            <div className="flex flex-col sm:flex-row xl:flex-col items-center gap-4">
              <div className="relative w-[168px] h-[168px] shrink-0">
                <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                  <circle cx="70" cy="70" r="54" fill="none" stroke="var(--line)" strokeWidth="16" />
                  {distribution.map((d) => {
                    const len = Math.max(0, (d.pct / 100) * donutC);
                    const dash = `${len} ${donutC - len}`;
                    const el = (
                      <circle key={d.currency} cx="70" cy="70" r="54" fill="none" stroke={d.color} strokeWidth="16" strokeDasharray={dash} strokeDashoffset={-offsetAcc * donutC} />
                    );
                    offsetAcc += d.pct / 100;
                    return el;
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xs text-muted">总资产</span>
                  <span className="text-lg font-bold num mt-0.5">{hidden ? '••••' : formatCompact(overview.total_asset)}</span>
                  <span className="text-2xs text-muted2">USDT</span>
                </div>
              </div>
              <div className="flex-1 w-full space-y-2">
                {distribution.map((d) => (
                  <div key={d.currency} className="flex items-center gap-2 text-sm">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: d.color }} />
                    <span className="w-12 font-medium">{d.currency}</span>
                    <span className="flex-1 h-1.5 rounded-full bg-line overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${d.pct}%`, background: d.color }} /></span>
                    <span className="num text-muted w-12 text-right">{d.pct.toFixed(1)}%</span>
                    <span className="num w-20 text-right">{hidden ? '••••' : formatCompact(d.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="mt-4 pt-3 border-t border-line grid grid-cols-2 gap-2 text-xs text-muted">
            <div>合约账户权益占比 <span className="text-ink num">{overview.total_asset > 0 ? ((overview.futures_equity / overview.total_asset) * 100).toFixed(1) : '0.0'}%</span></div>
            <div className="text-right">保证金占用率 <span className="text-ink num">{overview.total_asset > 0 ? ((overview.margin_used / overview.total_asset) * 100).toFixed(1) : '0.0'}%</span></div>
          </div>
        </div>
      </div>

      {/* ledger */}
      <div className="panel overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-line">
          <div>
            <h2 className="text-lg font-semibold">资金流水</h2>
            <p className="text-xs text-muted mt-0.5">记录每一笔入金、交易、划转、手续费、资金费与盈亏，可追溯、可审计</p>
          </div>
          <div className="flex items-center gap-2">
            <select value={ledgerAccount} onChange={(e) => { setLedgerAccount(e.target.value); setLedgerPage(1); }} className="input h-8 text-sm w-[118px]">
              <option value="">全部账户</option>
              <option value="spot">现货账户</option>
              <option value="futures">合约账户</option>
              <option value="funding">资金账户</option>
            </select>
            <select value={ledgerType} onChange={(e) => { setLedgerType(e.target.value); setLedgerPage(1); }} className="input h-8 text-sm w-[132px]">
              <option value="">全部类型</option>
              {LEDGER_TYPES.map((t) => <option key={t} value={t}>{LEDGER_TYPE_LABEL[t] || t}</option>)}
            </select>
          </div>
        </div>
        {ledgerLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : ledger.length === 0 ? (
          <EmptyState icon={<Wallet size={30} />} title="暂无资金流水" description="您的入金、交易、划转与盈亏记录会显示在这里。" className="py-10" />
        ) : (
          <div className="overflow-x-auto scroll-thin">
            <table className="table-vg min-w-[860px]">
              <thead>
                <tr><th>时间</th><th>类型</th><th>账户</th><th>币种</th><th className="text-right">金额</th><th className="text-right">变动后余额</th><th>备注</th></tr>
              </thead>
              <tbody>
                {ledger.map((e) => (
                  <tr key={e.id}>
                    <td className="text-muted num text-sm">{formatTime(e.created_at, true)}</td>
                    <td><span className="chip">{LEDGER_TYPE_LABEL[e.type] || e.type}</span></td>
                    <td className="text-muted">{ACCOUNT_LABEL[e.account_type] || e.account_type}</td>
                    <td className="font-medium">{e.currency}</td>
                    <td className={`text-right num font-medium ${e.amount >= 0 ? 'text-up' : 'text-down'}`}>{formatSigned(e.amount, Math.abs(e.amount) < 1 ? 6 : 4)}</td>
                    <td className="text-right num text-muted">{formatQty(e.balance_after)}</td>
                    <td className="text-muted text-sm max-w-[360px] truncate" title={e.note}>{e.note || '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={ledgerPage} pageSize={PAGE_SIZE} total={ledgerTotal} onChange={setLedgerPage} />
      </div>

      {/* transfer modal */}
      <Modal
        open={transferOpen}
        onClose={() => { if (!submitting) setTransferOpen(false); }}
        title="账户划转"
        subtitle="在现货、合约与资金账户之间即时划转虚拟资产，免手续费"
        width={430}
        footer={
          <>
            <button className="btn btn-outline" disabled={submitting} onClick={() => setTransferOpen(false)}>取消</button>
            <button className="btn btn-primary px-6" disabled={submitting} onClick={doTransfer}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认划转</button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-[1fr_28px_1fr] items-end gap-2">
            <div>
              <label className="label">从</label>
              <select value={trFrom} onChange={(e) => { setTrFrom(e.target.value); if (e.target.value === trTo) setTrTo(e.target.value === 'spot' ? 'futures' : 'spot'); }} className="input h-10">
                <option value="spot">现货账户</option><option value="futures">合约账户</option><option value="funding">资金账户</option>
              </select>
            </div>
            <button className="h-10 flex items-center justify-center text-muted hover:text-accent" onClick={() => { setTrFrom(trTo); setTrTo(trFrom); }} title="互换方向"><ArrowLeftRight size={16} /></button>
            <div>
              <label className="label">到</label>
              <select value={trTo} onChange={(e) => setTrTo(e.target.value)} className="input h-10">
                <option value="spot" disabled={trFrom === 'spot'}>现货账户</option><option value="futures" disabled={trFrom === 'futures'}>合约账户</option><option value="funding" disabled={trFrom === 'funding'}>资金账户</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label">币种</label>
            <select value={trCurrency} onChange={(e) => setTrCurrency(e.target.value)} className="input h-10">
              {TRANSFER_COINS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-sm text-muted">划转数量</span>
              <span className="text-sm text-muted">可用 <span className="text-ink num">{formatQty(sourceAvailable)}</span> {trCurrency}</span>
            </div>
            <div className="relative">
              <input value={trAmount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setTrAmount(e.target.value)} inputMode="decimal" placeholder="请输入划转数量" className="input h-10 pr-16 num" />
              <button onClick={() => setTrAmount(String(sourceAvailable))} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-accent hover:underline">全部</button>
            </div>
          </div>
          <div className="rounded-lg bg-panel2 border border-line px-3 py-2.5 text-sm flex justify-between"><span className="text-muted">手续费</span><span className="text-up">免费</span></div>
        </div>
      </Modal>

      {/* deposit modal */}
      <Modal
        open={depositOpen}
        onClose={() => { if (!submitting) setDepositOpen(false); }}
        title="模拟充值"
        subtitle="仅用于游戏内补充虚拟资产，不会产生任何真实转账或扣款"
        width={420}
        footer={
          <>
            <button className="btn btn-outline" disabled={submitting} onClick={() => setDepositOpen(false)}>取消</button>
            <button className="btn btn-primary px-6" disabled={submitting} onClick={doDeposit}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认模拟充值</button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">币种</label>
              <select value={depCurrency} onChange={(e) => setDepCurrency(e.target.value)} className="input h-10">
                {['USDT', 'USDC', 'BTC', 'ETH'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label">虚拟网络</label>
              <select value={depNetwork} onChange={(e) => setDepNetwork(e.target.value)} className="input h-10">
                {['TRC20', 'ERC20', 'BEP20', 'SOL', 'VIRTUAL'].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">充值数量</label>
            <div className="relative">
              <input value={depAmount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setDepAmount(e.target.value)} inputMode="decimal" placeholder="请输入充值数量" className="input h-10 pr-16 num" />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{depCurrency}</span>
            </div>
            <div className="flex gap-2 mt-2">
              {[1000, 5000, 10000, 50000].map((v) => (
                <button key={v} onClick={() => setDepAmount(String(v))} className="btn btn-outline btn-sm text-xs num flex-1">{v.toLocaleString()}</button>
              ))}
            </div>
          </div>
          <div className="rounded-lg bg-accent/8 border border-accent/20 px-3 py-2.5 text-xs text-muted leading-relaxed">
            模拟充值将直接计入您的现货账户可用余额，并生成一条“模拟充值”流水。单笔上限 10,000,000。
          </div>
        </div>
      </Modal>

      {/* reset modal */}
      <Modal
        open={resetOpen}
        onClose={() => { if (!submitting) setResetOpen(false); }}
        title={<span className="flex items-center gap-2"><AlertTriangle size={18} className="text-down" /> 一键重置账户</span>}
        subtitle="此操作会清空当前账户的全部交易数据，并将资产恢复为初始状态，操作前请确认。"
        width={460}
        danger
        footer={
          <>
            <button className="btn btn-outline" disabled={submitting} onClick={() => setResetOpen(false)}>取消</button>
            <button className="btn btn-danger px-5" disabled={submitting || resetConfirm.trim().toUpperCase() !== 'RESET'} onClick={doReset}>
              {submitting && <Loader2 size={15} className="animate-spin" />} 确认重置账户
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-down/30 bg-down-soft p-3.5 text-sm leading-relaxed">
            <div className="font-semibold text-down mb-2">重置后将发生以下变更：</div>
            <ul className="space-y-1.5 text-muted list-disc pl-4">
              <li>清空全部 <b className="text-ink">现货、合约、杠杆持仓</b>（持仓不会保留或结算）</li>
              <li>撤销并清空全部 <b className="text-ink">当前委托与历史委托</b></li>
              <li>清空全部 <b className="text-ink">成交明细与资金流水</b></li>
              <li>所有账户余额清零，现货账户恢复为 <b className="text-accent">{formatNumber(config.initial_capital, 0)} USDT</b></li>
              <li>当前数据将归档到重置日志，自选列表与个人设置保留</li>
            </ul>
          </div>
          <div>
            <label className="label">请输入 <span className="text-down font-mono font-semibold">RESET</span> 以确认操作</label>
            <input value={resetConfirm} onChange={(e) => setResetConfirm(e.target.value)} placeholder="RESET" className="input h-10 font-mono tracking-wider" autoComplete="off" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
