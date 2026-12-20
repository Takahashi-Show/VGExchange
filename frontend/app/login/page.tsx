'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Eye, EyeOff, Loader2, Lock, UserRound, Zap } from 'lucide-react';
import AuthShell from '@/components/auth/AuthShell';
import { useAuthStore } from '@/lib/store/auth';
import { toast } from '@/lib/store/toast';
import { ApiError } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const login = useAuthStore((s) => s.login);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (ready && user) {
      router.replace(user.role === 'admin' ? '/admin' : '/trade/BTC-USDT');
    }
  }, [ready, user, router]);

  const doLogin = async (id: string, pwd: string) => {
    setError('');
    if (!id.trim() || !pwd) {
      setError('请输入账号和密码');
      return;
    }
    setSubmitting(true);
    try {
      const u = await login(id.trim(), pwd);
      toast.success(`欢迎回来，${u.nickname || u.username}`, u.role === 'admin' ? '已登录管理员账户' : '账户资产已同步');
      router.replace(u.role === 'admin' ? '/admin' : '/trade/BTC-USDT');
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : '登录失败，请稍后重试';
      setError(msg);
      toast.error('登录失败', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await doLogin(identifier, password);
  };

  return (
    <AuthShell mode="login">
      <div>
        <h2 className="text-[28px] font-bold tracking-tight text-ink">欢迎回来</h2>
        <p className="text-md text-muted mt-2">登录您的 VirtualGold 账户，继续您的模拟交易之旅</p>
      </div>

      {error && (
        <div className="mt-5 rounded-lg border border-down/30 bg-down-soft px-3.5 py-2.5 text-sm text-down">{error}</div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="label">邮箱 / 用户名</label>
          <div className="relative">
            <UserRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
            <input
              className="input h-11 pl-9"
              placeholder="请输入邮箱或用户名"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoComplete="username"
              autoFocus
            />
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-sm text-muted">登录密码</label>
            <button type="button" className="text-sm text-accent hover:underline" onClick={() => toast.info('演示环境', '本平台为模拟交易游戏，请使用演示账号或重新注册；密码可联系管理员重置。')}>
              忘记密码？
            </button>
          </div>
          <div className="relative">
            <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted2" />
            <input
              type={showPwd ? 'text' : 'password'}
              className="input h-11 pl-9 pr-10"
              placeholder="请输入登录密码"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
            <button type="button" onClick={() => setShowPwd((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label="显示或隐藏密码">
              {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={submitting} className="btn btn-primary w-full h-11 text-md mt-2">
          {submitting ? <Loader2 size={17} className="animate-spin" /> : null}
          {submitting ? '登录中...' : '登录'}
          {!submitting && <ArrowRight size={16} />}
        </button>
      </form>

      <div className="my-6 flex items-center gap-3 text-xs text-muted2">
        <span className="flex-1 h-px bg-line" />
        快速体验演示账号
        <span className="flex-1 h-px bg-line" />
      </div>

      <button
        type="button"
        disabled={submitting}
        onClick={() => {
          setIdentifier('demo@virtualgold.io');
          setPassword('Demo@123456');
          doLogin('demo@virtualgold.io', 'Demo@123456');
        }}
        className="w-full rounded-lg border border-line2 bg-panel hover:border-accent/50 transition-colors px-4 py-3 flex items-center gap-3 text-left group"
      >
        <span className="w-9 h-9 rounded-lg bg-accent/15 border border-accent/25 flex items-center justify-center text-accent">
          <Zap size={17} />
        </span>
        <span className="flex-1">
          <span className="block text-base font-medium text-ink">一键登录演示账户</span>
          <span className="block text-xs text-muted mt-0.5">demo@virtualgold.io · 初始本金 100,000 USDT</span>
        </span>
        <ArrowRight size={16} className="text-muted group-hover:text-accent group-hover:translate-x-0.5 transition-all" />
      </button>

      <div className="mt-5 rounded-lg bg-panel2 border border-line px-3.5 py-3 text-xs text-muted leading-relaxed">
        <div className="flex justify-between gap-2"><span>演示账号</span><span className="text-ink font-mono">demo / Demo@123456</span></div>
        <div className="flex justify-between gap-2 mt-1"><span>管理员账号</span><span className="text-ink font-mono">admin / Admin@123456</span></div>
      </div>

      <p className="mt-6 text-center text-xs text-muted2 leading-relaxed">
        登录即表示您同意
        <Link href="/settings?tab=support" className="text-muted hover:text-accent mx-1">《用户协议》</Link>
        与
        <Link href="/settings?tab=support" className="text-muted hover:text-accent mx-1">《隐私政策》</Link>
        。本平台为模拟交易游戏，不涉及真实资金。
      </p>
    </AuthShell>
  );
}
