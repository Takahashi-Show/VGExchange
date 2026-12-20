import Link from 'next/link';
import clsx from 'clsx';

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="vg-gold" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF3B0" />
          <stop offset="0.45" stopColor="#FCD535" />
          <stop offset="1" stopColor="#D19E0B" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#0B0B0D" stroke="url(#vg-gold)" strokeWidth="1.5" />
      <path d="M7.5 9.5L16 24L24.5 9.5H19.8L16 16.8L12.2 9.5H7.5Z" fill="url(#vg-gold)" />
      <path d="M12.2 9.5L16 16.8L19.8 9.5" stroke="#0B0B0D" strokeWidth="1.1" strokeLinejoin="round" />
      <circle cx="24.2" cy="7.8" r="2" fill="#FCD535" />
    </svg>
  );
}

export default function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Link href="/" className={clsx('flex items-center gap-2 shrink-0 group', className)} aria-label="VirtualGold Exchange">
      <LogoMark size={compact ? 26 : 30} />
      {!compact && (
        <span className="flex items-baseline gap-1.5">
          <span className="text-[17px] font-bold tracking-tight text-ink">
            Virtual<span className="gold-text">Gold</span>
          </span>
          <span className="hidden sm:inline-flex items-center h-[16px] px-1.5 rounded-[3px] border border-accent/40 text-[9px] font-semibold text-accent tracking-wider">
            DEMO
          </span>
        </span>
      )}
    </Link>
  );
}
