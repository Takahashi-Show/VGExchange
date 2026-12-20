'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeftRight, BookOpen, ChevronRight, ClipboardList, Coins, ExternalLink, LayoutDashboard,
  Loader2, LogOut, RotateCcw, ScrollText, Settings2, ShieldAlert, Users,
} from 'lucide-react';
import { useAuthStore } from '@/lib/store/auth';

const NAV: { href: string; label: string; icon: typeof Users; group: string }[] = [
  { href: '/admin', label: '仪表盘', icon: LayoutDashboard, group: '概览' },
  { href: '/admin/users', label: '用户管理', icon: Users, group: '运营' },
  { href: '/admin/orders', label: '订单管理', icon: ClipboardList, group: '交易' },
  { href: '/admin/trades', label: '成交管理', icon: ArrowLeftRight, group: '交易' },
  { href: '/admin/ledger', label: '流水审计', icon: BookOpen, group: '交易' },
  { href: '/admin/liquidations', label: '强平记录', icon: ShieldAlert, group: '风控' },
  { href: '/admin/resets', label: '重置日志', icon: RotateCcw, group: '风控' },
  { href: '/admin/pairs', label: '币种与交易对', icon: Coins, group: '系统' },
  { href: '/admin/config', label: '系统配置', icon: Settings2, group: '系统' },
  { href: '/admin/logs', label: '操作日志', icon: ScrollText, group: '系统' },
];

const GROUPS = ['概览', '运营', '交易', '风控', '系统'];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const refreshMe = useAuthStore((s) => s.refreshMe);
  const logout = useAuthStore((s) => s.logout);
  const isLogin = pathname === '/admin/login';

  useEffect(() => {
    if (!isLogin && ready) {
      if (!user || user.role !== 'admin') router.replace('/admin/login');
      else refreshMe();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id, user?.role, isLogin]);

  if (isLogin) return <>{children}</>;

  if (!ready || !user || user.role !== 'admin') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg text-muted">
        <div className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin" /> 正在验证管理员身份…</div>
      </div>
    );
  }

  const current = NAV.find((n) => (n.href === '/admin' ? pathname === '/admin' : pathname.startsWith(n.href)));

  const doLogout = async () => {
    await logout();
    router.replace('/admin/login');
  };

  return (
    <div className="min-h-screen bg-bg text-ink flex">
      {/* Sidebar */}
      <aside className="hidden lg:flex flex-col w-[224px] shrink-0 border-r border-line bg-panel sticky top-0 h-screen">
        <Link href="/admin" className="h-[56px] px-4 flex items-center gap-2.5 border-b border-line">
          <span className="w-8 h-8 rounded-lg bg-accent text-accent-ink font-extrabold flex items-center justify-center text-sm">VG</span>
          <span className="leading-tight">
            <span className="block text-sm font-bold gold-text">VirtualGold</span>
            <span className="block text-[10px] text-muted tracking-wide">ADMIN CONSOLE</span>
          </span>
        </Link>
        <nav className="flex-1 overflow-y-auto scroll-thin p-2.5">
          {GROUPS.map((g) => {
            const items = NAV.filter((n) => n.group === g);
            if (!items.length) return null;
            return (
              <div key={g} className="mb-2.5">
                <div className="px-2.5 pt-2 pb-1.5 text-[10px] font-medium text-muted2 tracking-wider">{g}</div>
                {items.map((n) => {
                  const Icon = n.icon;
                  const active = current?.href === n.href;
                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm mb-0.5 transition-colors ${active ? 'bg-accent/12 text-accent font-semibold' : 'text-muted hover:text-ink hover:bg-[var(--hover)]'}`}
                      style={active ? { background: 'color-mix(in srgb, var(--accent) 12%, transparent)' } : undefined}
                    >
                      <Icon size={15} />
                      <span className="flex-1 truncate">{n.label}</span>
                      {active && <ChevronRight size={13} />}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="p-3 border-t border-line text-[11px] text-muted2">v1.0.0 · 模拟盘管理后台</div>
      </aside>

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[56px] sticky top-0 z-40 border-b border-line bg-panel/95 backdrop-blur flex items-center justify-between gap-3 px-3 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="lg:hidden w-7 h-7 rounded-md bg-accent text-accent-ink font-extrabold flex items-center justify-center text-xs">VG</span>
            <span className="text-md font-semibold text-ink truncate">{current?.label || '管理后台'}</span>
            <span className="hidden sm:inline chip text-[10px] border-accent/40 text-accent bg-accent/10">模拟盘</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link href="/trade/BTC-USDT" className="btn btn-ghost btn-sm h-8 px-2.5 text-xs" target="_blank">
              <ExternalLink size={13} /> <span className="hidden sm:inline">返回主站</span>
            </Link>
            <div className="hidden sm:flex items-center gap-2 px-2 h-8 rounded-lg bg-panel2 border border-line">
              <span className="w-5 h-5 rounded-full bg-accent/20 text-accent text-[10px] font-bold flex items-center justify-center">
                {(user.nickname || user.username || 'A').slice(0, 1).toUpperCase()}
              </span>
              <span className="text-xs text-ink max-w-[100px] truncate">{user.nickname || user.username}</span>
              <span className="text-[10px] text-accent">管理员</span>
            </div>
            <button className="btn btn-ghost btn-sm h-8 px-2.5 text-xs" onClick={doLogout}>
              <LogOut size={13} /> 退出
            </button>
          </div>
        </header>

        {/* Mobile nav */}
        <div className="lg:hidden border-b border-line bg-panel overflow-x-auto scroll-thin px-2 py-1.5 flex gap-1">
          {NAV.map((n) => {
            const active = current?.href === n.href;
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`shrink-0 px-2.5 h-7 rounded-md text-xs inline-flex items-center gap-1 ${active ? 'bg-accent text-accent-ink font-semibold' : 'text-muted bg-panel2'}`}
              >
                {n.label}
              </Link>
            );
          })}
        </div>

        <main className="flex-1 p-3 sm:p-5 max-w-[1500px] w-full mx-auto animate-fadeIn">{children}</main>
      </div>
    </div>
  );
}
