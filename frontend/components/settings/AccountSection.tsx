'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle, BadgeCheck, Download, Gauge, Layers, Loader2, RotateCcw, ShieldAlert, Trash2, Wallet,
} from 'lucide-react';
import Modal from '../ui/Modal';
import { SectionHeader, SettingCard } from './common';
import { api, ApiError, downloadFile } from '@/lib/api';
import { useAuthStore } from '@/lib/store/auth';
import { FALLBACK_CONFIG, useMarketStore } from '@/lib/store/market';
import { toast } from '@/lib/store/toast';
import type { User } from '@/lib/types';

function feeText(v: number) {
  return `${(v * 100).toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

export default function AccountSection() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user) as User;
  const setUser = useAuthStore((s) => s.setUser);
  const refreshMe = useAuthStore((s) => s.refreshMe);
  const logout = useAuthStore((s) => s.logout);
  const config = useMarketStore((s) => s.config) || FALLBACK_CONFIG;

  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [resetting, setResetting] = useState(false);

  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateConfirm, setDeactivateConfirm] = useState('');
  const [deactivatePassword, setDeactivatePassword] = useState('');
  const [deactivating, setDeactivating] = useState(false);

  const [exporting, setExporting] = useState(false);

  const feeOverride = user.fee_override || {};
  const spotTaker = feeOverride.taker != null ? Number(feeOverride.taker) : config.taker_fee;
  const spotMaker = feeOverride.maker != null ? Number(feeOverride.maker) : config.maker_fee;
  const futTaker = feeOverride.taker != null ? Number(feeOverride.taker) : config.futures_taker_fee;
  const futMaker = feeOverride.maker != null ? Number(feeOverride.maker) : config.futures_maker_fee;

  const doReset = async () => {
    if (resetConfirm.trim().toUpperCase() !== 'RESET') {
      toast.error('请输入 RESET 以确认重置');
      return;
    }
    setResetting(true);
    try {
      const res = await api<{ message: string }>('/account/reset', {
        method: 'POST',
        body: { confirm: resetConfirm.trim(), reason: resetReason.trim() || undefined },
      });
      await refreshMe();
      toast.success('账户已重置', res.message);
      setResetOpen(false);
      setResetConfirm('');
      setResetReason('');
    } catch (e) {
      toast.error('重置失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setResetting(false);
    }
  };

  const doExport = async () => {
    setExporting(true);
    try {
      await downloadFile('/settings/export', `virtualgold-account-${user.username}.json`);
      toast.success('导出成功', '已下载包含账户、持仓、订单、成交与流水的 JSON 文件');
    } catch (e) {
      toast.error('导出失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setExporting(false);
    }
  };

  const doDeactivate = async () => {
    if (deactivateConfirm.trim().toUpperCase() !== 'DEACTIVATE') {
      toast.error('请输入 DEACTIVATE 以确认注销');
      return;
    }
    if (!deactivatePassword) {
      toast.error('请输入登录密码');
      return;
    }
    setDeactivating(true);
    try {
      const res = await api<{ message: string }>('/settings/deactivate', {
        method: 'POST',
        body: { confirm: deactivateConfirm.trim(), password: deactivatePassword },
      });
      toast.success('账户已注销', res.message);
      setDeactivateOpen(false);
      await logout(true);
      router.push('/login');
    } catch (e) {
      toast.error('注销失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setDeactivating(false);
    }
  };

  return (
    <div>
      <SectionHeader title="账户管理" desc="查看您的账户等级与费率、管理账户模式，以及执行数据导出、账户重置或注销等操作。" />

      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="panel p-4 relative overflow-hidden">
            <div className="absolute -right-8 -top-8 w-28 h-28 rounded-full opacity-[0.08]" style={{ background: 'var(--accent)' }} />
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">账户等级</span>
              <BadgeCheck size={16} className="text-accent" />
            </div>
            <div className="mt-2 flex items-end gap-2">
              <span className="text-[28px] font-bold gold-text leading-none">VIP 0</span>
              <span className="text-xs text-muted mb-1">普通用户</span>
            </div>
            <div className="text-xs text-muted mt-2 leading-relaxed">模拟盘账户，费率固定按系统配置执行，不参与真实等级晋升。</div>
          </div>

          <div className="panel p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">现货费率</span>
              <Gauge size={16} className="text-accent" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <div className="text-[11px] text-muted2">Maker</div>
                <div className="text-lg font-semibold num">{feeText(spotMaker)}</div>
              </div>
              <div>
                <div className="text-[11px] text-muted2">Taker</div>
                <div className="text-lg font-semibold num">{feeText(spotTaker)}</div>
              </div>
            </div>
            <div className="text-xs text-muted mt-2">杠杆交易沿用现货费率标准。</div>
          </div>

          <div className="panel p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">合约费率</span>
              <Layers size={16} className="text-accent" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <div className="text-[11px] text-muted2">Maker</div>
                <div className="text-lg font-semibold num">{feeText(futMaker)}</div>
              </div>
              <div>
                <div className="text-[11px] text-muted2">Taker</div>
                <div className="text-lg font-semibold num">{feeText(futTaker)}</div>
              </div>
            </div>
            <div className="text-xs text-muted mt-2">最高杠杆 {config.max_leverage}x · 维持保证金率 {feeText(config.maintenance_margin_rate)}</div>
          </div>
        </div>

        <SettingCard title="账户模式" desc="VirtualGold 采用经典的三账户分账模式，资金可在账户间自由划转">
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-line">
            {[
              { icon: Wallet, name: '现货账户', desc: '用于现货买卖与杠杆借币交易，也可作为全仓合约的保证金来源（需划转至合约账户）。', tag: '默认账户' },
              { icon: Layers, name: '合约账户', desc: '用于永续合约开仓、追加保证金与结算资金费，支持逐仓与全仓两种保证金模式。', tag: '支持逐仓/全仓' },
              { icon: ShieldAlert, name: '资金账户', desc: '用于存放闲置虚拟资产，不参与任何交易与风控，适合作为资金隔离的中转站。', tag: '安全隔离' },
            ].map((a) => (
              <div key={a.name} className="p-4">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-panel2 border border-line flex items-center justify-center text-accent"><a.icon size={15} /></span>
                  <div>
                    <div className="text-md font-semibold text-ink">{a.name}</div>
                    <div className="text-[11px] text-muted2">{a.tag}</div>
                  </div>
                </div>
                <p className="text-xs text-muted mt-2.5 leading-relaxed">{a.desc}</p>
              </div>
            ))}
          </div>
          <div className="px-4 py-3 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-panel2/40">
            <div className="text-xs text-muted">当前模式：<span className="text-ink font-medium">经典账户模式（现货 / 合约 / 资金分账）</span></div>
            <button className="btn btn-outline btn-sm h-8" onClick={() => router.push('/assets')}>前往资产划转</button>
          </div>
        </SettingCard>

        <SettingCard title="数据与账户操作" desc="导出账户数据、重置模拟盘或注销账户">
          <div className="divide-y divide-line">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4">
              <div>
                <div className="text-md font-medium text-ink">导出账户数据</div>
                <div className="text-xs text-muted mt-0.5 leading-relaxed">下载 JSON 文件，包含个人资料、资产总览、余额、持仓、订单、成交与资金流水。</div>
              </div>
              <button className="btn btn-outline btn-sm h-9 shrink-0" onClick={doExport} disabled={exporting}>
                {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} 导出 JSON
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4">
              <div>
                <div className="text-md font-medium text-ink flex items-center gap-2">一键重置账户 <span className="chip text-[10px] border-accent/40 text-accent bg-accent/10">模拟盘专属</span></div>
                <div className="text-xs text-muted mt-0.5 leading-relaxed">
                  清空当前所有订单、成交、持仓与资金流水，并将资产恢复为 {config.initial_capital.toLocaleString()} USDT 初始本金。重置前的状态会归档到重置日志。
                </div>
              </div>
              <button className="btn btn-outline btn-sm h-9 shrink-0" onClick={() => setResetOpen(true)}>
                <RotateCcw size={14} /> 重置账户
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4">
              <div>
                <div className="text-md font-medium text-down">注销账户</div>
                <div className="text-xs text-muted mt-0.5 leading-relaxed">注销后账户将被标记为已注销并立即退出登录，无法继续登录使用（模拟操作，数据保留用于审计）。</div>
              </div>
              <button className="btn btn-danger btn-sm h-9 shrink-0" onClick={() => setDeactivateOpen(true)} disabled={user.role === 'admin'}>
                <Trash2 size={14} /> 注销账户
              </button>
            </div>
          </div>
        </SettingCard>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => { if (!resetting) setResetOpen(false); }}
        title="一键重置账户"
        subtitle="此操作将清空您的全部交易数据并恢复初始虚拟本金，请谨慎操作"
        width={440}
        danger
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setResetOpen(false)} disabled={resetting}>取消</button>
            <button className="btn btn-danger btn-sm h-9" onClick={doReset} disabled={resetting || resetConfirm.trim().toUpperCase() !== 'RESET'}>
              {resetting ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} 确认重置
            </button>
          </>
        }
      >
        <div className="rounded-lg border border-down/30 bg-down/10 p-3 text-xs text-ink leading-relaxed flex gap-2">
          <AlertTriangle size={16} className="text-down shrink-0 mt-0.5" />
          <div>
            将删除所有 <b>订单、成交、持仓、资金流水</b> 与账户余额，并恢复为 <b>{config.initial_capital.toLocaleString()} USDT</b>（现货账户）。
            该操作不可撤销，但会记录在重置日志中。
          </div>
        </div>
        <div className="mt-4">
          <label className="label">确认口令</label>
          <input className="input h-10" placeholder="请输入 RESET" value={resetConfirm} onChange={(e) => setResetConfirm(e.target.value)} autoFocus />
        </div>
        <div className="mt-3">
          <label className="label">重置原因（可选）</label>
          <input className="input h-10" placeholder="例如：策略测试完毕，重新开始" value={resetReason} onChange={(e) => setResetReason(e.target.value)} maxLength={80} />
        </div>
      </Modal>

      <Modal
        open={deactivateOpen}
        onClose={() => { if (!deactivating) setDeactivateOpen(false); }}
        title="注销账户"
        subtitle="注销后当前登录会话将失效，且该账户无法再次登录"
        width={440}
        danger
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setDeactivateOpen(false)} disabled={deactivating}>取消</button>
            <button
              className="btn btn-danger btn-sm h-9"
              onClick={doDeactivate}
              disabled={deactivating || deactivateConfirm.trim().toUpperCase() !== 'DEACTIVATE' || !deactivatePassword}
            >
              {deactivating ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} 确认注销
            </button>
          </>
        }
      >
        <div className="rounded-lg border border-down/30 bg-down/10 p-3 text-xs text-ink leading-relaxed flex gap-2">
          <AlertTriangle size={16} className="text-down shrink-0 mt-0.5" />
          <div>请输入登录密码与确认口令 <b>DEACTIVATE</b>。注销为模拟操作，管理员账户不可注销。</div>
        </div>
        <div className="mt-4">
          <label className="label">登录密码</label>
          <input type="password" className="input h-10" placeholder="请输入登录密码" value={deactivatePassword} onChange={(e) => setDeactivatePassword(e.target.value)} autoFocus />
        </div>
        <div className="mt-3">
          <label className="label">确认口令</label>
          <input className="input h-10" placeholder="请输入 DEACTIVATE" value={deactivateConfirm} onChange={(e) => setDeactivateConfirm(e.target.value)} />
        </div>
      </Modal>
    </div>
  );
}
