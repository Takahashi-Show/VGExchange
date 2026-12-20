export type MarketType = 'spot' | 'leverage' | 'futures';
export type OrderSide = 'buy' | 'sell';
export type OrderType = 'market' | 'limit';
export type MarginMode = 'isolated' | 'cross';

export interface Ticker {
  symbol: string;
  base: string;
  quote: string;
  last: number;
  open24h: number;
  change24h: number;
  changePct24h: number;
  high24h: number;
  low24h: number;
  vol24h: number;
  volQuote24h: number;
  bid: number;
  ask: number;
  bidSz: number;
  askSz: number;
  fundingRate: number;
  nextFundingTime: number;
  markPrice?: number;
  source: string;
  updatedAt: string;
}

export interface MarketStatus {
  source: string;
  degraded: boolean;
  message: string;
  last_success_at: string | null;
  poll_seconds: number;
}

export interface Pair {
  symbol: string;
  base: string;
  quote: string;
  kind: string;
  price_precision: number;
  qty_precision: number;
  min_qty: number;
  min_notional: number;
  taker_fee: number;
  maker_fee: number;
  max_leverage: number;
  spot_enabled: boolean;
  leverage_enabled: boolean;
  futures_enabled: boolean;
  enabled: boolean;
  sort_order: number;
  seed_price: number;
}

export interface Currency {
  code: string;
  name: string;
  kind: string;
  color: string;
  precision: number;
  sort_order: number;
  enabled: boolean;
}

export interface Preferences {
  theme: 'dark' | 'light' | 'system';
  language: 'zh-CN' | 'en-US';
  quote_currency: 'USDT' | 'USD' | 'CNY';
  kline_color: 'green_up' | 'red_up';
  order_confirm: boolean;
  default_leverage: number;
  default_order_type: 'limit' | 'market';
  density: 'comfortable' | 'compact';
  notifications: {
    price_alert: boolean;
    order_fill: boolean;
    liquidation: boolean;
    funding: boolean;
    announcement: boolean;
    channels: { email: boolean; inapp: boolean };
  };
}

export interface User {
  id: number;
  email: string;
  username: string;
  role: 'user' | 'admin';
  status: 'active' | 'frozen' | 'deactivated';
  nickname: string;
  avatar: string | null;
  bio: string;
  phone: string | null;
  country: string;
  kyc_status: string;
  google_auth_enabled: boolean;
  anti_phishing_code: string | null;
  has_fund_password: boolean;
  preferences: Preferences;
  created_at: string;
  last_login_at?: string | null;
  fee_override?: Record<string, any>;
  last_ip?: string | null;
}

export interface BalanceItem {
  currency: string;
  available: number;
  frozen: number;
  total: number;
  price_usdt: number;
  value_usdt: number;
}

export interface AccountSummary {
  account_type: 'spot' | 'futures' | 'funding';
  label: string;
  value_usdt: number;
  balances: BalanceItem[];
  wallet_balance?: number;
  unrealized_pnl?: number;
  margin_used?: number;
  available?: number;
}

export interface PositionView {
  id: number;
  symbol: string;
  market_type: 'leverage' | 'futures';
  side: 'long' | 'short';
  margin_mode: MarginMode;
  leverage: number;
  qty: number;
  entry_price: number;
  mark_price: number;
  margin: number;
  borrowed: number;
  liq_price: number;
  realized_pnl: number;
  fee: number;
  funding_fee: number;
  tp_price: number | null;
  sl_price: number | null;
  status: string;
  close_reason?: string | null;
  opened_at: string;
  closed_at?: string | null;
  unrealized_pnl: number;
  unrealized_pnl_pct: number;
  notional: number;
  maintenance_margin?: number;
  margin_ratio: number;
  effective_margin: number;
}

export interface Overview {
  total_asset: number;
  spot_value: number;
  futures_equity: number;
  funding_value: number;
  available_usdt: number;
  unrealized_pnl: number;
  realized_pnl: number;
  today_pnl: number;
  today_realized_pnl: number;
  cumulative_pnl: number;
  cumulative_pnl_pct: number;
  margin_used: number;
  accounts: Record<'spot' | 'futures' | 'funding', AccountSummary>;
  positions: PositionView[];
  initial_capital: number;
}

export interface Order {
  id: number;
  order_no: string;
  user_id: number;
  symbol: string;
  market_type: MarketType;
  side: OrderSide;
  order_type: OrderType;
  price: number | null;
  qty: number;
  filled_qty: number;
  avg_price: number | null;
  status: 'open' | 'partial' | 'filled' | 'canceled' | 'expired' | 'rejected';
  fee: number;
  fee_currency: string;
  frozen_amount: number;
  frozen_currency: string;
  realized_pnl: number;
  leverage: number;
  margin_mode: MarginMode;
  reduce_only: boolean;
  tp_price: number | null;
  sl_price: number | null;
  reject_reason: string | null;
  created_at: string;
  updated_at: string;
  filled_at: string | null;
  username?: string;
  email?: string;
}

export interface Trade {
  id: number;
  trade_no: string;
  order_id: number | null;
  user_id: number;
  symbol: string;
  market_type: MarketType;
  side: OrderSide;
  price: number;
  qty: number;
  quote_qty: number;
  fee: number;
  fee_currency: string;
  realized_pnl: number;
  role: string;
  created_at: string;
  username?: string;
}

export interface LedgerEntry {
  id: number;
  user_id: number;
  account_type: string;
  currency: string;
  type: string;
  amount: number;
  balance_after: number;
  ref_id: string | null;
  note: string;
  created_at: string;
  username?: string;
}

export interface Kline {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface DepthData {
  symbol: string;
  bids: [number, number, number][];
  asks: [number, number, number][];
  ts: number;
  source: string;
}

export interface PublicTrade {
  id: string;
  price: number;
  qty: number;
  side: 'buy' | 'sell';
  ts: number;
}

export interface PublicConfig {
  app_name: string;
  initial_capital: number;
  taker_fee: number;
  maker_fee: number;
  futures_taker_fee: number;
  futures_maker_fee: number;
  maintenance_margin_rate: number;
  max_leverage: number;
  max_leverage_spot: number;
  funding_interval_hours: number;
  allow_virtual_deposit: boolean;
  site_announcement: string;
  market_source: string;
}
