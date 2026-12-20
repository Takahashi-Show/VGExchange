import { create } from 'zustand';
import { api } from '../api';
import type { Currency, MarketStatus, Pair, PublicConfig, Ticker } from '../types';
import { DEFAULT_PREFS } from './prefs';

interface MarketState {
  tickers: Record<string, Ticker>;
  pairs: Pair[];
  currencies: Currency[];
  config: PublicConfig | null;
  status: MarketStatus;
  wsStatus: 'idle' | 'connecting' | 'live' | 'reconnecting' | 'offline';
  staticLoaded: boolean;
  connect: () => void;
  disconnect: () => void;
  loadStatic: () => Promise<void>;
  refreshTickers: () => Promise<void>;
  refreshConfig: () => Promise<void>;
}

let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let shouldReconnect = true;

const DEFAULT_STATUS: MarketStatus = {
  source: 'init',
  degraded: false,
  message: '正在连接行情服务...',
  last_success_at: null,
  poll_seconds: 2,
};

function wsUrl(): string {
  if (typeof window === 'undefined') return '';
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${window.location.host}/ws/market`;
}

function normalizeTickers(list: Ticker[]): Record<string, Ticker> {
  const map: Record<string, Ticker> = {};
  for (const t of list) map[t.symbol] = t;
  return map;
}

export const useMarketStore = create<MarketState>((set, get) => ({
  tickers: {},
  pairs: [],
  currencies: [],
  config: null,
  status: DEFAULT_STATUS,
  wsStatus: 'idle',
  staticLoaded: false,

  loadStatic: async () => {
    if (get().staticLoaded) return;
    // Mark early to avoid duplicate concurrent loads from multiple components.
    set({ staticLoaded: true });
    try {
      const [pairsRes, currRes, cfgRes] = await Promise.all([
        api<{ pairs: Pair[] }>('/market/pairs', { auth: false }),
        api<{ currencies: Currency[] }>('/market/currencies', { auth: false }),
        api<PublicConfig>('/public/config', { auth: false }),
      ]);
      set({ pairs: pairsRes.pairs.filter((p) => p.enabled), currencies: currRes.currencies, config: cfgRes });
    } catch {
      set({ staticLoaded: false });
      setTimeout(() => get().loadStatic(), 3000);
    }
  },

  refreshTickers: async () => {
    try {
      const res = await api<{ tickers: Ticker[]; status: MarketStatus }>('/market/tickers', { auth: false });
      set({ tickers: normalizeTickers(res.tickers), status: res.status });
    } catch {
      /* keep previous snapshot */
    }
  },

  refreshConfig: async () => {
    try {
      const cfg = await api<PublicConfig>('/public/config', { auth: false });
      set({ config: cfg });
    } catch {
      /* ignore */
    }
  },

  connect: () => {
    if (typeof window === 'undefined') return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    shouldReconnect = true;
    if (!get().staticLoaded) get().loadStatic();
    if (Object.keys(get().tickers).length === 0) get().refreshTickers();

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) get().refreshTickers();
    }, 5000);

    const open = () => {
      set({ wsStatus: get().wsStatus === 'idle' ? 'connecting' : 'reconnecting' });
      try {
        ws = new WebSocket(wsUrl());
      } catch {
        scheduleReconnect();
        return;
      }
      ws.onopen = () => set({ wsStatus: 'live' });
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'tickers' && Array.isArray(msg.data)) {
            set({ tickers: normalizeTickers(msg.data), status: msg.status || get().status });
          }
        } catch {
          /* ignore malformed frame */
        }
      };
      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          /* ignore */
        }
      };
      ws.onclose = () => {
        ws = null;
        if (shouldReconnect) {
          set({ wsStatus: 'reconnecting' });
          scheduleReconnect();
        }
      };
    };
    const scheduleReconnect = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (shouldReconnect) open();
      }, 2000);
    };
    open();
  },

  disconnect: () => {
    shouldReconnect = false;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (pollTimer) clearInterval(pollTimer);
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
    ws = null;
    set({ wsStatus: 'offline' });
  },
}));

export const FALLBACK_CONFIG: PublicConfig = {
  app_name: 'VirtualGold Exchange',
  initial_capital: 100000,
  taker_fee: 0.001,
  maker_fee: 0.0008,
  futures_taker_fee: 0.0005,
  futures_maker_fee: 0.0002,
  maintenance_margin_rate: 0.005,
  max_leverage: 20,
  max_leverage_spot: 10,
  funding_interval_hours: 8,
  allow_virtual_deposit: true,
  site_announcement: '',
  market_source: 'okx',
};

export function defaultPair(symbol: string): Pair {
  const [base, quote] = symbol.split('-');
  return {
    symbol, base: base || symbol, quote: quote || 'USDT', kind: 'main', price_precision: 4, qty_precision: 4,
    min_qty: 0.0001, min_notional: 1, taker_fee: 0.001, maker_fee: 0.0008, max_leverage: 10,
    spot_enabled: true, leverage_enabled: true, futures_enabled: true, enabled: true, sort_order: 999, seed_price: 1,
  };
}

export function preferredQuoteCurrency(): string {
  return DEFAULT_PREFS.quote_currency;
}
