'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Fingerprint, KeyRound, Loader2, LockKeyhole, MailCheck, MapPin,
  Monitor, Plus, ShieldCheck, Smartphone, Trash2, Wallet, XCircle,
} from 'lucide-react';
import Modal from '../ui/Modal';
import { Toggle, EmptyState } from '../ui/Bits';
import { SectionHeader, SettingCard } from './common';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/store/auth';
import { toast } from '@/lib/store/toast';
import { formatFullTime, formatTime, timeAgo } from '@/lib/format';
import type { User } from '@/lib/types';

interface Device { id: number; device: string; browser: string; ip: string; location: string; last_active: string; sessions: number; current: boolean; }
interface LoginRow { id: number; device: string; browser: string; ip: string; location: string; success: boolean; created_at: string; }
interface Address { id: number; currency: string; network: string; address: string; label: string; created_at: string; }

export default function SecuritySection() {
  const user = useAuthStore((s) => s.user) as User;
  const setUser = useAuthStore((s) => s.setUser);
  const refreshMe = useAuthStore((s) => s.refreshMe);

  const [devices, setDevices] = useState<Device[]>([]);
  const [history, setHistory] = useState<LoginRow[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);

  const [pwdOpen, setPwdOpen] = useState(false);
  const [fundOpen, setFundOpen] = useState(false);
  const [antiOpen, setAntiOpen] = useState(false);
  const [addrOpen, setAddrOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [fundPwd, setFundPwd] = useState('');
  const [fundPwd2, setFundPwd2] = useState('');
  const [antiCode, setAntiCode] = useState(user.anti_phishing_code || '');
  const [addrCurrency, setAddrCurrency] = useState('USDT');
  const [addrNetwork, setAddrNetwork] = useState('TRC20');
  const [addrValue, setAddrValue] = useState('');
  const [addrLabel, setAddrLabel] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, h, a] = await Promise.all([
        api<{ devices: Device[] }>('/settings/devices'),
        api<{ history: LoginRow[] }>('/settings/login-history?limit=12'),
        api<{ addresses: Address[] }>('/settings/withdrawal-addresses'),
      ]);
      setDevices(d.devices || []);
      setHistory(h.history || []);
      setAddresses(a.addresses || []);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const score = 40 + (user.google_auth_enabled ? 20 : 0) + (user.has_fund_password ? 15 : 0) + (user.anti_phishing_code ? 10 : 0) + (user.phone ? 15 : 0);
  const scoreLabel = score >= 85 ? '高' : score >= 65 ? '中' : '低';
  const scoreColor = score >= 85 ? 'bg-up' : score >= 65 ? 'bg-accent' : 'bg-down';

  const changePassword = async () => {
    if (!curPwd || !newPwd) { toast.error('请填写当前密码与新密码'); return; }
    if (newPwd.length < 8 || !/[A-Za-z]/.test(newPwd) || !/\d/.test(newPwd)) { toast.error('新密码需至少 8 位，且同时包含字母和数字'); return; }
    if (newPwd !== confirmPwd) { toast.error('两次输入的新密码不一致'); return; }
    setSubmitting(true);
    try {
      const res = await api<{ message: string }>('/settings/password', { method: 'POST', body: { current_password: curPwd, new_password: newPwd } });
      toast.success('登录密码修改成功', res.message);
      setPwdOpen(false);
      setCurPwd(''); setNewPwd(''); setConfirmPwd('');
    } catch (e) {
      toast.error('修改失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const setFundPassword = async () => {
    if (fundPwd.length < 6 || !/[A-Za-z]/.test(fundPwd) || !/\d/.test(fundPwd)) { toast.error('资金密码需至少 6 位，且同时包含字母和数字'); return; }
    if (fundPwd !== fundPwd2) { toast.error('两次输入的资金密码不一致'); return; }
    setSubmitting(true);
    try {
      await api('/settings/fund-password', { method: 'POST', body: { password: fundPwd } });
      toast.success('资金密码设置成功', '提现与大额划转时将校验资金密码（模拟）');
      setFundOpen(false);
      setFundPwd(''); setFundPwd2('');
      await refreshMe();
    } catch (e) {
      toast.error('设置失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleGoogle = async (enabled: boolean) => {
    try {
      const res = await api<{ message: string; google_auth_enabled: boolean }>('/settings/google-auth', { method: 'POST', body: { enabled } });
      setUser({ ...user, google_auth_enabled: res.google_auth_enabled });
      toast.success(res.message, enabled ? '模拟已绑定谷歌验证器，登录与提现时将要求输入 6 位动态码' : '已关闭谷歌验证，账户安全等级下降');
    } catch (e) {
      toast.error('操作失败', e instanceof ApiError ? e.message : '请稍后重试');
    }
  };

  const saveAnti = async () => {
    setSubmitting(true);
    try {
      const res = await api<{ message: string; anti_phishing_code: string | null }>('/settings/anti-phishing', { method: 'PUT', body: { code: antiCode.trim() } });
      setUser({ ...user, anti_phishing_code: res.anti_phishing_code });
      toast.success('防钓鱼码已更新', res.anti_phishing_code ? '平台发给您的邮件将包含该防钓鱼码' : '已清除防钓鱼码');
      setAntiOpen(false);
    } catch (e) {
      toast.error('保存失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const addAddress = async () => {
    if (addrValue.trim().length < 8) { toast.error('请输入有效的提现地址'); return; }
    setSubmitting(true);
    try {
      const res = await api<{ message: string; address: Address }>('/settings/withdrawal-addresses', { method: 'POST', body: { currency: addrCurrency, network: addrNetwork, address: addrValue.trim(), label: addrLabel.trim() } });
      toast.success('提现地址已添加', res.message);
      setAddrOpen(false);
      setAddrValue(''); setAddrLabel('');
      await load();
    } catch (e) {
      toast.error('添加失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const removeAddress = async (a: Address) => {
    try {
      await api(`/settings/withdrawal-addresses/${a.id}`, { method: 'DELETE' });
      toast.success('提现地址已移除');
      await load();
    } catch (e) {
      toast.error('移除失败', e instanceof ApiError ? e.message : '请稍后重试');
    }
  };

  const removeDevice = async (d: Device) => {
    try {
      await api(`/settings/devices/${d.id}`, { method: 'DELETE' });
      toast.success('设备已移除', `${d.device} · ${d.browser} 的登录记录已清除`);
      await load();
    } catch (e) {
      toast.error('移除失败', e instanceof ApiError ? e.message : '请稍后重试');
    }
  };

  return (
    <div>
      <SectionHeader title="安全设置" desc="参考 OKX 安全中心，管理登录密码、资金密码、二次验证、防钓鱼码、登录设备与提现地址白名单。" />

      <div className="panel p-4 mb-4 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-accent/15 border border-accent/25 flex items-center justify-center text-accent shrink-0"><ShieldCheck size={22} /></div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-3">
              <span className="text-md font-semibold">账户安全评分</span>
              <span className={`text-sm font-semibold ${score >= 85 ? 'text-up' : score >= 65 ? 'text-accent' : 'text-down'}`}>{score} 分 · {scoreLabel}</span>
            </div>
            <div className="h-2 rounded-full bg-line overflow-hidden mt-2"><span className={`block h-full rounded-full ${scoreColor} transition-all`} style={{ width: `${score}%` }} /></div>
            <div className="text-xs text-muted mt-1.5">开启谷歌验证、设置资金密码与防钓鱼码可进一步提升账户安全等级。</div>
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <span className={`chip ${user.google_auth_enabled ? 'text-up border-up/25' : ''}`}>2FA {user.google_auth_enabled ? '已开启' : '未开启'}</span>
          <span className={`chip ${user.has_fund_password ? 'text-up border-up/25' : ''}`}>资金密码 {user.has_fund_password ? '已设置' : '未设置'}</span>
        </div>
      </div>

      <div className="space-y-4">
        <SettingCard title="安全项目" desc="所有安全设置修改后立即生效，并通过 Toast 反馈结果">
          <div className="divide-y divide-line">
            <div className="flex items-center gap-3.5 px-4 py-4">
              <div className="w-9 h-9 rounded-lg bg-panel2 border border-line flex items-center justify-center text-muted shrink-0"><LockKeyhole size={17} /></div>
              <div className="flex-1 min-w-0">
                <div className="text-md font-medium">登录密码</div>
                <div className="text-xs text-muted mt-0.5">建议定期更换密码，使用 8 位以上包含字母与数字的组合，不要与其他网站共用。</div>
              </div>
              <button className="btn btn-outline btn-sm h-8 px-3.5" onClick={() => { setCurPwd(''); setNewPwd(''); setConfirmPwd(''); setPwdOpen(true); }}>修改密码</button>
            </div>
            <div className="flex items-center gap-3.5 px-4 py-4">
              <div className="w-9 h-9 rounded-lg bg-panel2 border border-line flex items-center justify-center text-muted shrink-0"><Wallet size={17} /></div>
              <div className="flex-1 min-w-0">
                <div className="text-md font-medium flex items-center gap-2">资金密码 {user.has_fund_password ? <span className="text-xs text-up">已设置</span> : <span className="text-xs text-muted2">未设置</span>}</div>
                <div className="text-xs text-muted mt-0.5">用于虚拟提现、大额划转等资金操作的身份验证（模拟）。</div>
              </div>
              <button className="btn btn-outline btn-sm h-8 px-3.5" onClick={() => { setFundPwd(''); setFundPwd2(''); setFundOpen(true); }}>{user.has_fund_password ? '修改资金密码' : '设置资金密码'}</button>
            </div>
            <div className="flex items-center gap-3.5 px-4 py-4">
              <div className="w-9 h-9 rounded-lg bg-panel2 border border-line flex items-center justify-center text-muted shrink-0"><Fingerprint size={17} /></div>
              <div className="flex-1 min-w-0">
                <div className="text-md font-medium flex items-center gap-2">谷歌验证 (2FA) <span className="text-xs text-muted2 font-normal">模拟开关</span></div>
                <div className="text-xs text-muted mt-0.5">开启后，登录、提现与安全设置变更需要输入谷歌验证器中的 6 位动态验证码。</div>
              </div>
              <Toggle checked={user.google_auth_enabled} onChange={toggleGoogle} />
            </div>
            <div className="flex items-center gap-3.5 px-4 py-4">
              <div className="w-9 h-9 rounded-lg bg-panel2 border border-line flex items-center justify-center text-muted shrink-0"><MailCheck size={17} /></div>
              <div className="flex-1 min-w-0">
                <div className="text-md font-medium flex items-center gap-2">防钓鱼码 {user.anti_phishing_code ? <span className="text-xs text-up">已设置</span> : <span className="text-xs text-muted2">未设置</span>}</div>
                <div className="text-xs text-muted mt-0.5">设置专属防钓鱼码后，VirtualGold 发送的邮件中会显示该代码，帮助您识别钓鱼邮件。</div>
              </div>
              <button className="btn btn-outline btn-sm h-8 px-3.5" onClick={() => { setAntiCode(user.anti_phishing_code || ''); setAntiOpen(true); }}>{user.anti_phishing_code ? '修改防钓鱼码' : '设置防钓鱼码'}</button>
            </div>
            <div className="flex items-center gap-3.5 px-4 py-4">
              <div className="w-9 h-9 rounded-lg bg-panel2 border border-line flex items-center justify-center text-muted shrink-0"><MapPin size={17} /></div>
              <div className="flex-1 min-w-0">
                <div className="text-md font-medium">提现地址白名单 <span className="text-xs text-muted2 font-normal">({addresses.length} 个地址)</span></div>
                <div className="text-xs text-muted mt-0.5">仅允许向白名单中的地址发起虚拟提现，新地址添加后生效（模拟）。</div>
              </div>
              <button className="btn btn-outline btn-sm h-8 px-3.5" onClick={() => { setAddrValue(''); setAddrLabel(''); setAddrOpen(true); }}><Plus size={13} /> 添加地址</button>
            </div>
          </div>
        </SettingCard>

        <div className="grid grid-cols-1 2xl:grid-cols-2 gap-4">
          <SettingCard title="登录设备管理" desc="以下为近期登录过您账户的设备，可移除可疑设备记录">
            {loading ? (
              <div className="p-4 space-y-3">{[1, 2].map((i) => <div key={i} className="skeleton h-14" />)}</div>
            ) : devices.length === 0 ? (
              <EmptyState icon={<Monitor size={28} />} title="暂无登录设备" className="py-8" />
            ) : (
              <div className="divide-y divide-line">
                {devices.map((d) => (
                  <div key={d.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="w-9 h-9 rounded-lg bg-panel2 border border-line flex items-center justify-center text-muted shrink-0">
                      {d.device.includes('Mobile') ? <Smartphone size={16} /> : <Monitor size={16} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-base font-medium flex items-center gap-2 flex-wrap">
                        {d.device} · {d.browser}
                        {d.current && <span className="chip text-up border-up/25 bg-up-soft h-5">当前设备</span>}
                      </div>
                      <div className="text-xs text-muted mt-0.5 truncate">IP {d.ip} · {d.location} · 最近活跃 {timeAgo(d.last_active)} · 共 {d.sessions} 次登录</div>
                    </div>
                    {!d.current && (
                      <button className="btn btn-ghost btn-sm h-7 px-2 text-xs text-muted hover:text-down" onClick={() => removeDevice(d)}><Trash2 size={13} /> 移除</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </SettingCard>

          <SettingCard title="登录历史" desc="记录最近 12 次登录尝试，包括失败记录">
            {loading ? (
              <div className="p-4 space-y-3">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-8" />)}</div>
            ) : history.length === 0 ? (
              <EmptyState icon={<ShieldCheck size={28} />} title="暂无登录历史" className="py-8" />
            ) : (
              <div className="overflow-x-auto scroll-thin max-h-[330px] overflow-y-auto">
                <table className="table-vg min-w-[480px]">
                  <thead className="sticky top-0 bg-panel z-10"><tr><th>时间</th><th>设备 / 浏览器</th><th>IP 地址</th><th>结果</th></tr></thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="text-muted num text-sm">{formatTime(h.created_at, true)}</td>
                        <td>{h.device} · {h.browser}</td>
                        <td className="text-muted num text-sm">{h.ip} <span className="text-muted2">· {h.location}</span></td>
                        <td>{h.success ? <span className="inline-flex items-center gap-1 text-up text-sm"><CheckCircle2 size={13} /> 成功</span> : <span className="inline-flex items-center gap-1 text-down text-sm"><XCircle size={13} /> 失败</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SettingCard>
        </div>

        <SettingCard title="提现地址白名单" desc="虚拟提现仅支持白名单地址；本平台不提供真实提现，仅模拟地址管理体验" action={<button className="btn btn-outline btn-sm h-8" onClick={() => { setAddrValue(''); setAddrLabel(''); setAddrOpen(true); }}><Plus size={13} /> 添加地址</button>}>
          {addresses.length === 0 ? (
            <EmptyState icon={<MapPin size={28} />} title="暂无白名单地址" description="添加常用提现地址后，可避免向错误地址发起提现。" className="py-8" />
          ) : (
            <div className="overflow-x-auto scroll-thin">
              <table className="table-vg min-w-[720px]">
                <thead><tr><th>标签</th><th>币种</th><th>网络</th><th>地址</th><th>添加时间</th><th className="text-right">操作</th></tr></thead>
                <tbody>
                  {addresses.map((a) => (
                    <tr key={a.id}>
                      <td className="font-medium">{a.label || '未命名地址'}</td>
                      <td><span className="chip">{a.currency}</span></td>
                      <td className="text-muted">{a.network}</td>
                      <td className="font-mono text-sm text-muted max-w-[320px] truncate" title={a.address}>{a.address}</td>
                      <td className="text-muted num text-sm">{formatFullTime(a.created_at)}</td>
                      <td className="text-right"><button className="btn btn-ghost btn-sm h-7 px-2 text-xs hover:text-down" onClick={() => removeAddress(a)}><Trash2 size={13} /> 移除</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SettingCard>
      </div>

      {/* password modal */}
      <Modal open={pwdOpen} onClose={() => { if (!submitting) setPwdOpen(false); }} title="修改登录密码" subtitle="修改后请使用新密码登录，当前会话保持有效" width={420}
        footer={<><button className="btn btn-outline" disabled={submitting} onClick={() => setPwdOpen(false)}>取消</button><button className="btn btn-primary px-5" disabled={submitting} onClick={changePassword}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认修改</button></>}>
        <div className="space-y-3">
          <div><label className="label">当前密码</label><input type="password" value={curPwd} onChange={(e) => setCurPwd(e.target.value)} className="input h-10" placeholder="请输入当前登录密码" autoComplete="current-password" /></div>
          <div><label className="label">新密码</label><input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} className="input h-10" placeholder="至少 8 位，包含字母和数字" autoComplete="new-password" /></div>
          <div><label className="label">确认新密码</label><input type="password" value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} className="input h-10" placeholder="请再次输入新密码" autoComplete="new-password" /></div>
        </div>
      </Modal>

      {/* fund password modal */}
      <Modal open={fundOpen} onClose={() => { if (!submitting) setFundOpen(false); }} title={user.has_fund_password ? '修改资金密码' : '设置资金密码'} subtitle="资金密码用于虚拟提现与安全验证，请勿与登录密码相同" width={420}
        footer={<><button className="btn btn-outline" disabled={submitting} onClick={() => setFundOpen(false)}>取消</button><button className="btn btn-primary px-5" disabled={submitting} onClick={setFundPassword}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认设置</button></>}>
        <div className="space-y-3">
          <div><label className="label">资金密码</label><input type="password" value={fundPwd} onChange={(e) => setFundPwd(e.target.value)} className="input h-10" placeholder="至少 6 位，包含字母和数字" autoComplete="new-password" /></div>
          <div><label className="label">确认资金密码</label><input type="password" value={fundPwd2} onChange={(e) => setFundPwd2(e.target.value)} className="input h-10" placeholder="请再次输入资金密码" autoComplete="new-password" /></div>
          <div className="rounded-lg bg-panel2 border border-line px-3 py-2.5 text-xs text-muted leading-relaxed flex gap-2"><AlertTriangle size={14} className="text-accent shrink-0 mt-0.5" /> 本平台为模拟交易游戏，资金密码仅作为模拟安全体验，不涉及真实资金。</div>
        </div>
      </Modal>

      {/* anti-phishing modal */}
      <Modal open={antiOpen} onClose={() => { if (!submitting) setAntiOpen(false); }} title="设置防钓鱼码" subtitle="设置后，来自 VirtualGold 的邮件会在显著位置显示该代码；留空保存可清除" width={400}
        footer={<><button className="btn btn-outline" disabled={submitting} onClick={() => setAntiOpen(false)}>取消</button><button className="btn btn-primary px-5" disabled={submitting} onClick={saveAnti}>{submitting && <Loader2 size={15} className="animate-spin" />} 保存</button></>}>
        <div>
          <label className="label">防钓鱼码（4-16 位字母或数字）</label>
          <input value={antiCode} onChange={(e) => setAntiCode(e.target.value)} maxLength={16} className="input h-10 font-mono tracking-wider" placeholder="例如 VG-2026" />
        </div>
      </Modal>

      {/* address modal */}
      <Modal open={addrOpen} onClose={() => { if (!submitting) setAddrOpen(false); }} title="添加提现地址" subtitle="仅用于模拟地址白名单管理，不会发起真实链上转账" width={440}
        footer={<><button className="btn btn-outline" disabled={submitting} onClick={() => setAddrOpen(false)}>取消</button><button className="btn btn-primary px-5" disabled={submitting} onClick={addAddress}>{submitting && <Loader2 size={15} className="animate-spin" />} 确认添加</button></>}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">币种</label><select value={addrCurrency} onChange={(e) => setAddrCurrency(e.target.value)} className="input h-10">{['USDT', 'USDC', 'BTC', 'ETH', 'TRX', 'SOL'].map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
            <div><label className="label">网络</label><select value={addrNetwork} onChange={(e) => setAddrNetwork(e.target.value)} className="input h-10">{['TRC20', 'ERC20', 'BEP20', 'BTC', 'SOL', 'Arbitrum'].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
          </div>
          <div><label className="label">地址</label><input value={addrValue} onChange={(e) => setAddrValue(e.target.value)} className="input h-10 font-mono text-sm" placeholder="请输入或粘贴钱包地址" /></div>
          <div><label className="label">标签（选填）</label><input value={addrLabel} onChange={(e) => setAddrLabel(e.target.value)} maxLength={20} className="input h-10" placeholder="例如：我的冷钱包" /></div>
        </div>
      </Modal>
    </div>
  );
}
