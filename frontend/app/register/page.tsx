'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Eye, EyeOff, Gift, Loader2, Lock, Mail, UserRound } from 'lucide-react';
import AuthShell from '@/components/auth/AuthShell';
import { useAuthStore } from '@/lib/store/auth';
import { toast } from '@/lib/store/toast';
import { ApiError } from '@/lib/api';

export default function RegisterPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const register = useAuthStore((s) => s.register);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [agree, setAgree] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (ready && user) router.replace('/trade/BTC-USDT');
  }, [ready, user, router]);

  const strength = useMemo(() => {
    let score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[A-Za-z]/.test(password) && /\d/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    return score;
  }, [password]);
  const strengthLabel = ['', '弱', '一般', '强', '很强'][strength];
  const strengthColor = ['bg-line', 'bg-down', 'bg-accent', 'bg-up', 'bg-up'][strength];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('请输入有效的邮箱地址');
      return;
    }
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username.trim())) {
      setError('用户名需为 3-20 位字母、数字或下划线');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('密码需至少 8 位，并同时包含字母和数字');
      return;
    }
    if (password !== confirm) {
      setError('两次输入的密码不一致');
      return;
    }
    if (!agree) {
      setError('请先阅读并同意用户协议与隐私政策');
      return;
    }
    setSubmitting(true);
    try {
      const u = await register({ email: email.trim(), username: username.trim(), password, nickname: nickname.trim() || undefined });
      toast.success('注册成功！', `已向您的现货账户发放 100,000 USDT 虚拟本金，欢迎 ${u.nickname || u.username}`);
      router.replace('/trade/BTC-USDT');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : '注册失败，请稍后重试';
      setError(msg);
      toast.error('注册失败', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell mode="register">
      <div>
        <h2 className="text-[28px] font-bold tracking-tight text-ink">创建账户</h2>
        <p className="text-md text-muted mt-2">注册即送 <span className="text-accent font-semibold">100,000 USDT</span> 虚拟本金，开启零风险交易体验</p>
      </div>

      {error && <div className="mt-5 rounded-lg border border-down/30 bg-down-soft px-3.5 py-2.5 text-sm text-down">{error}</div>}

      <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
        <div>
          <label className="label">邮箱地址</label>
          <div className="relative">
            <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
            <input className="input h-11 pl-9" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">用户名</label>
            <div className="relative">
              <UserRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
              <input className="input h-11 pl-9" placeholder="3-20 位字母数字" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
            </div>
          </div>
          <div>
            <label className="label">昵称 <span className="text-muted2">(选填)</span></label>
            <input className="input h-11" placeholder="怎么称呼您" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} />
          </div>
        </div>
        <div>
          <label className="label">登录密码</label>
          <div className="relative">
            <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
            <input
              type={showPwd ? 'text' : 'password'}
              className="input h-11 pl-9 pr-10"
              placeholder="至少 8 位，包含字母和数字"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
            <button type="button" onClick={() => setShowPwd((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label="显示或隐藏密码">
              {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {password && (
            <div className="mt-2 flex items-center gap-2">
              <div className="flex-1 grid grid-cols-4 gap-1">
                {[1, 2, 3, 4].map((i) => (
                  <span key={i} className={`h-1 rounded-full ${i <= strength ? strengthColor : 'bg-line'}`} />
                ))}
              </div>
              <span className="text-xs text-muted w-8 text-right">{strengthLabel}</span>
            </div>
          )}
        </div>
        <div>
          <label className="label">确认密码</label>
          <div className="relative">
            <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
            <input
              type={showPwd ? 'text' : 'password'}
              className="input h-11 pl-9"
              placeholder="请再次输入密码"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
            />
          </div>
        </div>

        <div className="rounded-lg bg-accent/8 border border-accent/20 px-3.5 py-2.5 flex items-center gap-2.5 text-sm">
          <Gift size={16} className="text-accent shrink-0" />
          <span className="text-muted">新用户礼包：<span className="text-ink font-semibold">100,000 USDT</span> 虚拟初始本金 + 全套交易功能</span>
        </div>

        <label className="flex items-start gap-2.5 text-sm text-muted cursor-pointer select-none pt-1">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 accent-[var(--accent)] w-4 h-4" />
          <span>
            我已阅读并同意
            <Link href="/settings?tab=support" className="text-accent mx-1 hover:underline">《用户协议》</Link>
            和
            <Link href="/settings?tab=support" className="text-accent mx-1 hover:underline">《隐私政策》</Link>
            ，理解本平台为模拟交易游戏，所有交易均为虚拟记账。
          </span>
        </label>

        <button type="submit" disabled={submitting} className="btn btn-primary w-full h-11 text-md mt-1">
          {submitting ? <Loader2 size={17} className="animate-spin" /> : null}
          {submitting ? '正在创建账户...' : '注册并领取 100,000 USDT'}
          {!submitting && <ArrowRight size={16} />}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        已有账户？<Link href="/login" className="text-accent font-medium hover:underline ml-1">立即登录</Link>
      </p>
    </AuthShell>
  );
}
