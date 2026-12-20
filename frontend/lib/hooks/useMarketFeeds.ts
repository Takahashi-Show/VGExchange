'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { DepthData, PublicTrade } from '../types';

/** Polls the public order book for the active symbol (backend caches OKX depth for ~1.2s). */
export function useDepth(symbol: string, limit = 20): DepthData | null {
  const [depth, setDepth] = useState<DepthData | null>(null);
  const symbolRef = useRef(symbol);
  useEffect(() => {
    symbolRef.current = symbol;
    setDepth(null);
    let alive = true;
    const load = async () => {
      try {
        const data = await api<DepthData>(`/market/depth?symbol=${encodeURIComponent(symbol)}&limit=${limit}`, { auth: false });
        if (alive && symbolRef.current === symbol) setDepth(data);
      } catch {
        /* keep previous snapshot */
      }
    };
    load();
    const timer = setInterval(load, 1500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [symbol, limit]);
  return depth;
}

/** Polls recent public trades for the active symbol. */
export function usePublicTrades(symbol: string, limit = 40): { trades: PublicTrade[]; source: string } {
  const [state, setState] = useState<{ trades: PublicTrade[]; source: string }>({ trades: [], source: '' });
  const symbolRef = useRef(symbol);
  useEffect(() => {
    symbolRef.current = symbol;
    setState({ trades: [], source: '' });
    let alive = true;
    const load = async () => {
      try {
        const data = await api<{ trades: PublicTrade[]; source: string }>(`/market/trades?symbol=${encodeURIComponent(symbol)}&limit=${limit}`, { auth: false });
        if (alive && symbolRef.current === symbol) setState({ trades: data.trades || [], source: data.source || '' });
      } catch {
        /* keep previous snapshot */
      }
    };
    load();
    const timer = setInterval(load, 1500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [symbol, limit]);
  return state;
}
