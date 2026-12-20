'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/store/auth';
import { clearTokens } from '@/lib/token';
import { toast } from '@/lib/store/toast';
import type { User } from '@/lib/types';

export default function AdminLoginPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const login = useAuthStore((s) => s.login);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (ready && user && user.role === 'admin') router.replace('/admin');
  }, [ready, user, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!identifier.trim() || !password) {
      setError('请输入管理员账号与密码');
      return;
    }
    setLoading(true);
    try {
      const u = await login(identifier.trim(), password);
      if (u.role !== 'admin') {
        // 非管理员：立即清理会话，避免污染主站登录态
        clearTokens();
        try { localStorage.removeItem('vg_user'); } catch { /* ignore */ }
        useAuthStore.setState({ user: null });
        setError('该账号不是管理员，无法登录管理后台');
        setLoading(false);
        return;
      }
      toast.success('管理员登录成功', `欢迎回来，${u.nickname || u.username}`);
      router.replace('/admin');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '登录失败，请稍后重试');
      setLoading(false);
    }
  };

  const fillAdmin = () => {
    setIdentifier('admin');
    setPassword('Admin@123456');
    setError('');
  };

  return (
    <div className="min-h-screen bg-bg text-ink flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 auth-grid-bg opacity-40 pointer-events-none" />
      <div className="absolute -top-32 -left-24 w-[420px] h-[420px] rounded-full opacity-[0.07] pointer-events-none" style={{ background: 'radial-gradient(circle, var(--accent), transparent 70%)' }} />
      <div className="absolute -bottom-32 -right-24 w-[420px] h-[420px] rounded-full opacity-[0.05] pointer-events-none" style={{ background: 'radial-gradient(circle, var(--info), transparent 70%)' }} />

      <div className="relative w-full max-w-[420px]">
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink mb-4 transition-colors">
          <ArrowLeft size={13} /> 返回主站
        </Link>
        <div className="panel p-6 sm:p-7" style={{ boxShadow: 'var(--shadow)' }}>
          <div className="flex items-center gap-3 mb-5">
            <span className="w-11 h-11 rounded-xl bg-accent text-accent-ink font-extrabold flex items-center justify-center text-lg">VG</span>
            <div>
              <div className="text-[18px] font-bold gold-text leading-tight">VirtualGold Admin</div>
              <div className="text-xs text-muted mt-0.5">模拟交易所管理后台</div>
            </div>
          </div>

          <div className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-2.5 text-xs text-ink leading-relaxed flex gap-2 mb-5">
            <ShieldCheck size={15} className="text-accent shrink-0 mt-0.5" />
            <div>
              仅管理员账号可访问。演示账号：<b>admin</b> / <b>Admin@123456</b>
              <button type="button" onClick={fillAdmin} className="ml-1.5 text-accent underline underline-offset-2 hover:opacity-80">一键填入</button>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-down/40 bg-down/10 px-3 py-2.5 text-xs text-down leading-relaxed">{error}</div>
          )}

          <form onSubmit={submit} className="space-y-3.5">
            <div>
              <label className="label">管理员账号</label>
              <div className="relative">
                <UserRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  className="input h-11 pl-9"
                  placeholder="用户名或邮箱"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </div>
            <div>
              <label className="label">登录密码</label>
              <div className="relative">
                <LockKeyhole size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  type={showPwd ? 'text' : 'password'}
                  className="input h-11 pl-9 pr-10"
                  placeholder="请输入密码"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd(!showPwd)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                  aria-label={showPwd ? '隐藏密码' : '显示密码'}
                >
                  {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
            <button type="submit" className="btn btn-primary w-full h-11 mt-1" disabled={loading}>
              {loading ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />} 登录管理后台
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-line text-[11px] text-muted2 leading-relaxed text-center">
            普通用户请前往 <Link href="/login" className="text-accent hover:underline">主站登录</Link>。管理后台所有操作均会记录到操作日志。
          </div>
        </div>
      </div>
    </div>
  );
}
