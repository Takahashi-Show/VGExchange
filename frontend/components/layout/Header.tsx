'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell, ChevronDown, KeyRound, LifeBuoy, LogOut, Menu, Search, Settings, ShieldCheck,
  SlidersHorizontal, User as UserIcon, Wallet, X, LayoutDashboard, CircleUserRound,
} from 'lucide-react';
import Logo from '../ui/Logo';
import { useAuthStore } from '@/lib/store/auth';
import { useMarketStore } from '@/lib/store/market';
import { usePrefsStore } from '@/lib/store/prefs';
import { toast } from '@/lib/store/toast';

const NAV = [
  { label: '行情', href: '/markets', match: '/markets' },
  { label: '交易', href: '/trade/BTC-USDT', match: '/trade' },
  { label: '合约', href: '/futures', match: '/futures' },
  { label: '杠杆', href: '/leverage', match: '/leverage' },
  { label: '资产', href: '/assets', match: '/assets' },
  { label: '订单', href: '/orders', match: '/orders' },
];

const USER_MENU = [
  { label: '个人资料', href: '/settings?tab=profile', icon: UserIcon },
  { label: '安全设置', href: '/settings?tab=security', icon: ShieldCheck },
  { label: '偏好设置', href: '/settings?tab=preferences', icon: SlidersHorizontal },
  { label: '账户管理', href: '/settings?tab=account', icon: Wallet },
  { label: 'API 管理', href: '/settings?tab=api', icon: KeyRound },
  { label: '通知设置', href: '/settings?tab=notifications', icon: Bell },
  { label: '帮助与支持', href: '/settings?tab=support', icon: LifeBuoy },
];

export default function Header() {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const wsStatus = useMarketStore((s) => s.wsStatus);
  const marketStatus = useMarketStore((s) => s.status);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  const live = wsStatus === 'live' && !marketStatus.degraded && marketStatus.source !== 'simulated';
  const fallback = marketStatus.degraded || marketStatus.source === 'simulated';
  const statusLabel = live ? '实时行情' : fallback ? '模拟兜底' : wsStatus === 'live' ? '实时行情' : '重连中';
  const statusColor = live ? 'bg-up' : fallback ? 'bg-accent' : 'bg-muted2';

  const handleLogout = async () => {
    await logout();
    setMenuOpen(false);
    toast.info('已退出登录', '期待您再次回来');
    router.push('/');
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 h-[56px] border-b border-line bg-bg/90 backdrop-blur-xl">
      <div className="h-full max-w-[1680px] mx-auto px-3 lg:px-5 flex items-center gap-2 lg:gap-5">
        <Logo />
        <nav className="hidden md:flex items-center gap-0.5 ml-1">
          {NAV.map((item) => {
            const active = pathname === item.match || pathname.startsWith(item.match + '/') || (item.match !== '/trade' && pathname === item.match);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative px-3 h-9 flex items-center rounded text-md transition-colors ${
                  active ? 'text-ink font-semibold' : 'text-muted hover:text-ink'
                }`}
              >
                {item.label}
                {active && <span className="absolute left-1/2 -translate-x-1/2 bottom-0.5 w-4 h-[2px] rounded-full bg-accent" />}
              </Link>
            );
          })}
        </nav>

        <div className="flex-1" />

        <div className="hidden lg:flex items-center gap-1.5 text-xs text-muted mr-1" title={marketStatus.message}>
          <span className={`w-1.5 h-1.5 rounded-full ${statusColor} ${live ? 'animate-pulse' : ''}`} />
          <span>{statusLabel}</span>
        </div>

        <Link href="/markets" className="hidden sm:flex w-8 h-8 items-center justify-center rounded text-muted hover:text-ink hover:bg-[var(--hover)]" aria-label="搜索币种">
          <Search size={17} />
        </Link>
        <Link href={user ? '/settings?tab=notifications' : '/login'} className="hidden sm:flex relative w-8 h-8 items-center justify-center rounded text-muted hover:text-ink hover:bg-[var(--hover)]" aria-label="通知">
          <Bell size={17} />
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-down" />
        </Link>

        {user ? (
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="flex items-center gap-2 h-9 pl-1 pr-1.5 rounded-full hover:bg-[var(--hover)] transition-colors"
            >
              <span className="w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold text-accent-ink" style={{ background: 'linear-gradient(135deg,#ffe58a,#fcd535 55%,#d9a514)' }}>
                {(user.nickname || user.username || 'U').slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden xl:block max-w-[88px] truncate text-sm text-ink">{user.nickname || user.username}</span>
              <ChevronDown size={14} className={`text-muted transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-[46px] w-[264px] rounded-xl border border-line2 bg-panel p-2 animate-slideIn" style={{ boxShadow: 'var(--shadow)' }}>
                <div className="flex items-center gap-3 px-2.5 py-2.5 mb-1 rounded-lg bg-panel2">
                  <span className="w-9 h-9 rounded-full flex items-center justify-center text-[15px] font-bold text-accent-ink" style={{ background: 'linear-gradient(135deg,#ffe58a,#fcd535 55%,#d9a514)' }}>
                    {(user.nickname || user.username || 'U').slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-ink truncate">{user.nickname || user.username}</div>
                    <div className="text-xs text-muted truncate">{user.email}</div>
                  </div>
                </div>
                <div className="px-2.5 pt-1.5 pb-1 text-2xs text-muted2 tracking-wider">账户与设置</div>
                {USER_MENU.map((m) => (
                  <Link key={m.href} href={m.href} className="menu-item" onClick={() => setMenuOpen(false)}>
                    <m.icon size={15} className="text-muted" />
                    <span>{m.label}</span>
                  </Link>
                ))}
                {user.role === 'admin' && (
                  <>
                    <div className="my-1.5 border-t border-line" />
                    <Link href="/admin" className="menu-item text-accent" onClick={() => setMenuOpen(false)}>
                      <LayoutDashboard size={15} />
                      <span>管理后台</span>
                    </Link>
                  </>
                )}
                <div className="my-1.5 border-t border-line" />
                <button onClick={handleLogout} className="menu-item w-full text-left hover:text-down">
                  <LogOut size={15} />
                  <span>退出登录</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link href="/login" className="btn btn-ghost h-8 px-3 text-sm hidden sm:inline-flex">登录</Link>
            <Link href="/register" className="btn btn-primary h-8 px-3.5 text-sm">注册</Link>
          </div>
        )}

        <button className="md:hidden w-9 h-9 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-[var(--hover)]" onClick={() => setMobileOpen((v) => !v)} aria-label="菜单">
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden fixed inset-x-0 top-[56px] bottom-0 z-40 bg-bg overflow-y-auto p-4 animate-fadeIn">
          <div className="grid grid-cols-3 gap-2 mb-4">
            {NAV.map((item) => {
              const active = pathname === item.match || pathname.startsWith(item.match + '/');
              return (
                <Link key={item.href} href={item.href} className={`h-11 rounded-lg border flex items-center justify-center text-md ${active ? 'border-accent/60 text-accent bg-accent/10 font-semibold' : 'border-line text-ink bg-panel'}`}>
                  {item.label}
                </Link>
              );
            })}
          </div>
          {user ? (
            <div className="panel p-3">
              <div className="flex items-center gap-3 pb-3 border-b border-line">
                <span className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-accent-ink" style={{ background: 'linear-gradient(135deg,#ffe58a,#fcd535 55%,#d9a514)' }}>
                  {(user.nickname || user.username).slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <div className="font-semibold text-md">{user.nickname || user.username}</div>
                  <div className="text-sm text-muted">{user.email}</div>
                </div>
              </div>
              <div className="pt-2 grid grid-cols-2 gap-1">
                {USER_MENU.map((m) => (
                  <Link key={m.href} href={m.href} className="menu-item">
                    <m.icon size={15} />
                    <span>{m.label}</span>
                  </Link>
                ))}
                {user.role === 'admin' && (
                  <Link href="/admin" className="menu-item text-accent">
                    <LayoutDashboard size={15} />
                    <span>管理后台</span>
                  </Link>
                )}
              </div>
              <button onClick={handleLogout} className="btn btn-outline w-full mt-3 text-down border-down/30">
                <LogOut size={15} /> 退出登录
              </button>
            </div>
          ) : (
            <div className="flex gap-2.5">
              <Link href="/login" className="btn btn-outline flex-1 h-11">登录</Link>
              <Link href="/register" className="btn btn-primary flex-1 h-11">注册</Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
