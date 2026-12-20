'use client';

import { useMarketStore } from '@/lib/store/market';

const FALLBACK_COLORS: Record<string, string> = {
  USDT: '#26A17B', USDC: '#2775CA', BTC: '#F7931A', ETH: '#627EEA', BNB: '#F3BA2F', TRX: '#EF0027',
  SOL: '#9945FF', XRP: '#5B8DEF', ADA: '#2A6FDB', DOGE: '#C2A633', SHIB: '#FFA409', PEPE: '#3D8130',
  WIF: '#C68B59', BONK: '#F5A623', AVAX: '#E84142', LINK: '#2A5ADA', LTC: '#8E9297', SUI: '#4DA2FF',
  DOT: '#E6007A', NEAR: '#7B8FA3', ARB: '#28A0F0', OP: '#FF0420', FIL: '#0090FF', UNI: '#FF007A',
  APT: '#8B93A7', ATOM: '#6F7CBA', INJ: '#00A3FF', WLD: '#4C82FB', TRUMP: '#C9A227', FLOKI: '#F5A623',
  BOME: '#6B4EFF',
};

const GLYPHS: Record<string, string> = {
  BTC: '₿', ETH: 'Ξ', USDT: '₮', USDC: '$', BNB: 'B', SOL: 'S', DOGE: 'Ð', XRP: 'X', ADA: 'A',
};

export function coinColor(code: string): string {
  const c = useMarketStore.getState().currencies.find((x) => x.code === code.toUpperCase());
  return c?.color || FALLBACK_COLORS[code.toUpperCase()] || '#8E8E99';
}

export default function CoinIcon({ code, size = 24, className }: { code: string; size?: number; className?: string }) {
  const upper = (code || '?').toUpperCase();
  const currencies = useMarketStore((s) => s.currencies);
  const color = currencies.find((c) => c.code === upper)?.color || FALLBACK_COLORS[upper] || '#8E8E99';
  const glyph = GLYPHS[upper] || upper.slice(0, 1);
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full shrink-0 font-bold ${className || ''}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.46,
        color,
        background: `color-mix(in srgb, ${color} 18%, transparent)`,
        border: `1px solid color-mix(in srgb, ${color} 38%, transparent)`,
        lineHeight: 1,
      }}
      aria-hidden="true"
    >
      {glyph}
    </span>
  );
}

export function CoinPairIcon({ symbol, size = 26 }: { symbol: string; size?: number }) {
  const [base, quote] = symbol.split('-');
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size + 10, height: size }}>
      <span className="relative z-10">
        <CoinIcon code={base} size={size} />
      </span>
      <span className="absolute left-[10px] top-[2px] ring-2 ring-[var(--panel)] rounded-full">
        <CoinIcon code={quote || 'USDT'} size={size - 6} />
      </span>
    </span>
  );
}
