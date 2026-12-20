import TradeClient from '@/components/trade/TradeClient';
import type { MarketType } from '@/lib/types';

export default function TradePage({
  params,
  searchParams,
}: {
  params: { symbol: string };
  searchParams?: { mode?: string };
}) {
  const symbol = decodeURIComponent(params.symbol || 'BTC-USDT').toUpperCase();
  const rawMode = searchParams?.mode || 'spot';
  const initialMode: MarketType = rawMode === 'futures' || rawMode === 'leverage' ? rawMode : 'spot';
  return <TradeClient symbol={symbol} initialMode={initialMode} />;
}
