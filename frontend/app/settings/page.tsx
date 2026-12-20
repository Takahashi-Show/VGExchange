'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Bell, KeyRound, LifeBuoy, LogIn, ShieldCheck, SlidersHorizontal, UserRound, Wallet,
} from 'lucide-react';
import ProfileSection from '@/components/settings/ProfileSection';
import SecuritySection from '@/components/settings/SecuritySection';
import PreferencesSection from '@/components/settings/PreferencesSection';
import AccountSection from '@/components/settings/AccountSection';
import ApiSection from '@/components/settings/ApiSection';
import NotificationsSection from '@/components/settings/NotificationsSection';
import SupportSection from '@/components/settings/SupportSection';
import { useAuthStore } from '@/lib/store/auth';
import type { User } from '@/lib/types';

type TabKey = 'profile' | 'security' | 'preferences' | 'account' | 'api' | 'notifications' | 'support';

const TAB_KEYS: TabKey[] = ['profile', 'security', 'preferences', 'account', 'api', 'notifications', 'support'];

const MENU: { group: string; items: { key: TabKey; label: string; icon: typeof UserRound; desc: string }[] }[] = [
  {
    group: '账户与安全',
    items: [
      { key: 'profile', label: '个人资料', icon: UserRound, desc: '公开资料与账户信息' },
      { key: 'security', label: '安全设置', icon: ShieldCheck, desc: '密码、验证与登录设备' },
    ],
  },
  {
    group: '偏好',
    items: [{ key: 'preferences', label: '偏好设置', icon: SlidersHorizontal, desc: '主题、语言与交易习惯' }],
  },
  {
    group: '账户',
    items: [
      { key: 'account', label: '账户管理', icon: Wallet, desc: '等级费率、重置与注销' },
      { key: 'api', label: 'API 管理', icon: KeyRound, desc: '创建与管理 API Key' },
    ],
  },
  {
    group: '通知',
    items: [{ key: 'notifications', label: '通知设置', icon: Bell, desc: '消息类型与通知渠道' }],
  },
  {
    group: '支持',
    items: [{ key: 'support', label: '帮助与支持', icon: LifeBuoy, desc: '常见问题与平台说明' }],
  },
];

function SettingsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const user = useAuthStore((s) => s.user) as User | null;
  const ready = useAuthStore((s) => s.ready);

  const initial = searchParams.get('tab');
  const [tab, setTab] = useState<TabKey>(TAB_KEYS.includes(initial as TabKey) ? (initial as TabKey) : 'profile');

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && TAB_KEYS.includes(t as TabKey) && t !== tab) setTab(t as TabKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const select = (key: TabKey) => {
    setTab(key);
    router.replace(`/settings?tab=${key}`, { scroll: false });
  };

  if (!ready) {
    return (
      <div className="mx-auto max-w-[1280px] px-3 sm:px-5 py-5">
        <div className="skeleton h-8 w-48 rounded mb-5" />
        <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-4">
          <div className="skeleton h-[360px] rounded-xl" />
          <div className="skeleton h-[420px] rounded-xl" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[1280px] px-3 sm:px-5 py-16 flex justify-center">
        <div className="panel max-w-[420px] w-full p-8 text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-accent/10 border border-accent/30 flex items-center justify-center text-accent mb-4">
            <LogIn size={24} />
          </div>
          <h1 className="text-[20px] font-bold text-ink">登录后管理账户设置</h1>
          <p className="text-sm text-muted mt-2 leading-relaxed">个人资料、安全设置、API 管理与偏好设置需要登录后才能访问。</p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <Link href="/login" className="btn btn-primary h-10 px-5">立即登录</Link>
            <Link href="/register" className="btn btn-outline h-10 px-5">注册账户</Link>
          </div>
        </div>
      </div>
    );
  }

  const uid = `VG${String(user.id).padStart(7, '0')}`;
  const kycLabel = user.kyc_status === 'verified' ? '已认证' : user.kyc_status === 'pending' ? '审核中' : '未认证';

  return (
    <div className="mx-auto max-w-[1360px] px-3 sm:px-5 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-4 items-start">
        {/* Sidebar */}
        <aside className="lg:sticky lg:top-[102px] space-y-3">
          <div className="panel p-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-accent/15 border border-accent/40 flex items-center justify-center text-accent font-bold text-md shrink-0 overflow-hidden">
                {user.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  (user.nickname || user.username || 'U').slice(0, 1).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <div className="text-md font-semibold text-ink truncate">{user.nickname || user.username}</div>
                <div className="text-[11px] text-muted num">UID {uid}</div>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-1.5 flex-wrap">
              <span className="chip text-[10px] border-accent/40 text-accent bg-accent/10">VIP 0</span>
              <span className={`chip text-[10px] ${user.kyc_status === 'verified' ? 'border-up/40 text-up bg-up/10' : 'border-line2 text-muted bg-panel2'}`}>
                {kycLabel}
              </span>
              {user.role === 'admin' && <span className="chip text-[10px] border-info/40 text-info bg-info/10">管理员</span>}
            </div>
          </div>

          <nav className="panel p-2 lg:max-h-[calc(100vh-230px)] overflow-y-auto scroll-thin">
            {/* mobile horizontal scroll */}
            <div className="lg:hidden flex gap-1 overflow-x-auto scroll-thin pb-1">
              {MENU.flatMap((g) => g.items).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    onClick={() => select(item.key)}
                    className={`shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs transition-colors ${tab === item.key ? 'bg-accent text-accent-ink font-semibold' : 'text-muted hover:text-ink bg-panel2'}`}
                  >
                    <Icon size={13} /> {item.label}
                  </button>
                );
              })}
            </div>
            <div className="hidden lg:block">
              {MENU.map((g) => (
                <div key={g.group} className="mb-2 last:mb-0">
                  <div className="px-3 pt-2 pb-1.5 text-[11px] font-medium text-muted2 tracking-wide">{g.group}</div>
                  {g.items.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.key;
                    return (
                      <button
                        key={item.key}
                        onClick={() => select(item.key)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-left transition-colors mb-0.5 ${active ? 'bg-accent/12 text-accent font-semibold' : 'text-muted hover:text-ink hover:bg-[var(--hover)]'}`}
                        style={active ? { background: 'color-mix(in srgb, var(--accent) 12%, transparent)' } : undefined}
                      >
                        <Icon size={15} className={active ? 'text-accent' : 'text-muted'} />
                        <span className="flex-1 truncate">{item.label}</span>
                        {active && <span className="w-1 h-1 rounded-full bg-accent" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>
        </aside>

        {/* Content */}
        <main className="min-w-0 animate-fadeIn" key={tab}>
          {tab === 'profile' && <ProfileSection />}
          {tab === 'security' && <SecuritySection />}
          {tab === 'preferences' && <PreferencesSection />}
          {tab === 'account' && <AccountSection />}
          {tab === 'api' && <ApiSection />}
          {tab === 'notifications' && <NotificationsSection />}
          {tab === 'support' && <SupportSection />}
        </main>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1280px] px-3 sm:px-5 py-5">
          <div className="skeleton h-8 w-48 rounded mb-5" />
          <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-4">
            <div className="skeleton h-[360px] rounded-xl" />
            <div className="skeleton h-[420px] rounded-xl" />
          </div>
        </div>
      }
    >
      <SettingsInner />
    </Suspense>
  );
}
