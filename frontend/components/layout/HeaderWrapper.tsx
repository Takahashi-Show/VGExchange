'use client';

import { usePathname } from 'next/navigation';
import Header from './Header';
import TickerTape from './TickerTape';
import MobileNav from './MobileNav';

export default function HeaderWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const bare = pathname.startsWith('/admin') || pathname === '/login' || pathname === '/register';
  if (bare) return <>{children}</>;
  return (
    <>
      <Header />
      <div className="pt-[56px]">
        <div className="sticky top-[56px] z-40">
          <TickerTape />
        </div>
        <main className="min-h-[calc(100vh-86px)] has-bottom-nav">{children}</main>
      </div>
      <MobileNav />
    </>
  );
}
