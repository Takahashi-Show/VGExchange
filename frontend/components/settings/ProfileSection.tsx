'use client';

import { useEffect, useState } from 'react';
import { BadgeCheck, CalendarDays, Loader2, Mail, Phone, Save, ShieldCheck, UserRound } from 'lucide-react';
import { SectionHeader, SettingCard } from './common';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/store/auth';
import { toast } from '@/lib/store/toast';
import { formatDate, formatFullTime } from '@/lib/format';
import type { User } from '@/lib/types';

const COUNTRIES = ['中国', '中国香港', '中国台湾', '中国澳门', '新加坡', '日本', '韩国', '美国', '英国', '加拿大', '澳大利亚', '其他'];

export default function ProfileSection() {
  const user = useAuthStore((s) => s.user) as User;
  const setUser = useAuthStore((s) => s.setUser);
  const [nickname, setNickname] = useState(user.nickname || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [country, setCountry] = useState(user.country || '中国');
  const [bio, setBio] = useState(user.bio || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNickname(user.nickname || '');
    setPhone(user.phone || '');
    setCountry(user.country || '中国');
    setBio(user.bio || '');
  }, [user.id]);

  const dirty = nickname !== (user.nickname || '') || phone !== (user.phone || '') || country !== (user.country || '中国') || bio !== (user.bio || '');

  const save = async () => {
    if (!nickname.trim()) {
      toast.error('昵称不能为空');
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ message: string; user: User }>('/settings/profile', {
        method: 'PUT',
        body: { nickname: nickname.trim(), phone: phone.trim() || null, country, bio: bio.trim() },
      });
      setUser({ ...user, ...res.user });
      toast.success('个人资料已保存');
    } catch (e) {
      toast.error('保存失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  const uid = `VG${String(user.id).padStart(7, '0')}`;

  return (
    <div>
      <SectionHeader title="个人资料" desc="管理您的公开资料与基础账户信息，这些信息将用于展示和账户识别。" />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 items-start">
        <div className="space-y-4">
          <SettingCard>
            <div className="p-5 flex flex-col sm:flex-row items-center sm:items-start gap-5">
              <div className="relative shrink-0">
                <div className="w-[76px] h-[76px] rounded-full flex items-center justify-center text-[30px] font-bold text-accent-ink" style={{ background: 'linear-gradient(135deg,#ffe58a,#fcd535 55%,#d9a514)' }}>
                  {(user.nickname || user.username || 'U').slice(0, 1).toUpperCase()}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-panel border border-line flex items-center justify-center text-accent" title="身份已验证"><BadgeCheck size={15} /></span>
              </div>
              <div className="flex-1 text-center sm:text-left min-w-0">
                <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                  <span className="text-xl font-bold truncate">{user.nickname || user.username}</span>
                  <span className="chip text-accent border-accent/30 bg-accent/10">VIP 0</span>
                  <span className="chip text-up border-up/25 bg-up-soft"><ShieldCheck size={11} /> 已完成 KYC</span>
                </div>
                <div className="text-sm text-muted mt-1">@{user.username} · UID {uid}</div>
                <div className="text-sm text-muted mt-1.5 max-w-[480px] leading-relaxed">{user.bio || '这个人很神秘，还没有填写个人简介。'}</div>
                <div className="flex items-center justify-center sm:justify-start gap-4 mt-3 text-xs text-muted flex-wrap">
                  <span className="flex items-center gap-1"><CalendarDays size={13} /> 注册于 {formatDate(user.created_at)}</span>
                  <span className="flex items-center gap-1"><Mail size={13} /> {user.email}</span>
                </div>
              </div>
            </div>
          </SettingCard>

          <SettingCard title="基本资料" desc="修改后点击保存即可生效">
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">昵称</label>
                  <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={24} className="input h-10" placeholder="请输入昵称" />
                </div>
                <div>
                  <label className="label">用户名 <span className="text-muted2">(不可修改)</span></label>
                  <input value={user.username} disabled className="input h-10 opacity-60 cursor-not-allowed" />
                </div>
                <div>
                  <label className="label">绑定邮箱 <span className="text-muted2">(登录账号)</span></label>
                  <div className="relative">
                    <input value={user.email} disabled className="input h-10 opacity-60 cursor-not-allowed pr-16" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-up">已绑定</span>
                  </div>
                </div>
                <div>
                  <label className="label">手机号 <span className="text-muted2">(虚拟)</span></label>
                  <div className="relative">
                    <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
                    <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+\-\s]/g, ''))} maxLength={20} className="input h-10 pl-9" placeholder="例如 +86 138 0000 0000" />
                  </div>
                </div>
                <div>
                  <label className="label">国家 / 地区</label>
                  <select value={country} onChange={(e) => setCountry(e.target.value)} className="input h-10">
                    {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">身份验证状态</label>
                  <div className="h-10 rounded bg-[var(--input)] border border-line px-3 flex items-center justify-between text-base">
                    <span className="flex items-center gap-1.5 text-up"><BadgeCheck size={15} /> 已完成身份认证 (Lv.2)</span>
                    <span className="text-xs text-muted2">模拟 KYC</span>
                  </div>
                </div>
              </div>
              <div>
                <label className="label">个人简介</label>
                <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} rows={3} className="input h-auto py-2.5 resize-none leading-relaxed" placeholder="介绍一下您的交易风格或兴趣..." />
                <div className="text-right text-xs text-muted2 mt-1">{bio.length} / 300</div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-line">
                <span className="text-xs text-muted">资料将展示在您的个人账户中，不会公开您的邮箱与手机号。</span>
                <button className="btn btn-primary px-5" disabled={saving || !dirty} onClick={save}>
                  {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} 保存修改
                </button>
              </div>
            </div>
          </SettingCard>
        </div>

        <div className="space-y-4">
          <SettingCard title="账户状态">
            <div className="divide-y divide-line">
              {[
                { label: '账户状态', value: user.status === 'active' ? '正常' : user.status === 'frozen' ? '已冻结' : '已注销', good: user.status === 'active' },
                { label: '身份验证 (KYC)', value: '已完成 · Lv.2', good: true },
                { label: '邮箱绑定', value: '已绑定', good: true },
                { label: '手机绑定', value: user.phone ? '已绑定' : '未绑定', good: Boolean(user.phone) },
                { label: '谷歌验证 (2FA)', value: user.google_auth_enabled ? '已开启' : '未开启', good: user.google_auth_enabled },
                { label: '资金密码', value: user.has_fund_password ? '已设置' : '未设置', good: user.has_fund_password },
                { label: '防钓鱼码', value: user.anti_phishing_code ? '已设置' : '未设置', good: Boolean(user.anti_phishing_code) },
              ].map((r) => (
                <div key={r.label} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-muted">{r.label}</span>
                  <span className={r.good ? 'text-up' : 'text-muted2'}>{r.value}</span>
                </div>
              ))}
            </div>
          </SettingCard>
          <SettingCard title="登录信息">
            <div className="p-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3"><span className="text-muted">注册时间</span><span className="num">{formatFullTime(user.created_at)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted">最近登录</span><span className="num">{user.last_login_at ? formatFullTime(user.last_login_at) : '--'}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted">账户 UID</span><span className="num font-mono">{uid}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted">账户角色</span><span>{user.role === 'admin' ? '管理员' : '普通用户'}</span></div>
            </div>
          </SettingCard>
        </div>
      </div>
    </div>
  );
}
