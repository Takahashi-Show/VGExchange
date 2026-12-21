'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CandlestickChart, LineChart, Repeat2, User, Wallet } from 'lucide-react';
import { useAuthStore } from '@/lib/store/auth';

const ITEMS = [
  { label: '行情', href: '/markets', match: '/markets', icon: LineChart },
  { label: '交易', href: '/trade/BTC-USDT', match: '/trade', icon: CandlestickChart },
  { label: '合约', href: '/futures', match: '/futures', icon: Repeat2 },
  { label: '资产', href: '/assets', match: '/assets', icon: Wallet },
];

export default function MobileNav() {
  const pathname = usePathname() || '/';
  const user = useAuthStore((s) => s.user);

  const isActive = (match: string) => {
    if (match === '/trade') return pathname.startsWith('/trade');
    return pathname === match || pathname.startsWith(`${match}/`);
  };

  const me = user
    ? { label: '我的', href: '/settings?tab=profile', match: '/settings', icon: User }
    : { label: '登录', href: '/login', match: '/login', icon: User };

  return (
    <nav
      className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t border-line bg-panel/95 backdrop-blur-xl"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      aria-label="底部导航"
    >
      <div className="h-[56px] grid grid-cols-5">
        {[...ITEMS, me].map((item) => {
          const Icon = item.icon;
          const active = isActive(item.match);
          return (
            <Link
              key={item.label}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-accent' : 'text-muted active:text-ink'
              }`}
            >
              <Icon size={20} strokeWidth={active ? 2.2 : 1.8} />
              <span className={`text-[10px] leading-none ${active ? 'font-semibold' : ''}`}>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
