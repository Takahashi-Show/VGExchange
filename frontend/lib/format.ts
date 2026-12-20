export function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

export function safeNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : fallback;
}

export function priceDecimals(v: number): number {
  const a = Math.abs(v);
  if (a === 0) return 2;
  if (a >= 1000) return 2;
  if (a >= 100) return 3;
  if (a >= 1) return 4;
  if (a >= 0.01) return 5;
  if (a >= 0.0001) return 6;
  if (a >= 0.000001) return 8;
  return 10;
}

export function formatPrice(v: number | null | undefined, precision?: number): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '--';
  const n = Number(v);
  const d = precision !== undefined ? precision : priceDecimals(n);
  const s = n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  return s;
}

export function formatNumber(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '--';
  return Number(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatCompact(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '--';
  const n = Number(v);
  const abs = Math.abs(n);
  if (abs >= 1e12) return (n / 1e12).toFixed(digits) + 'T';
  if (abs >= 1e9) return (n / 1e9).toFixed(digits) + 'B';
  if (abs >= 1e6) return (n / 1e6).toFixed(digits) + 'M';
  if (abs >= 1e4) return (n / 1e3).toFixed(digits) + 'K';
  if (abs >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: Math.min(digits, 4) });
  if (abs === 0) return '0';
  return n.toLocaleString('en-US', { maximumFractionDigits: 10 });
}

export function formatQty(v: number | null | undefined, precision?: number): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '--';
  const n = Number(v);
  if (precision !== undefined) {
    return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: precision });
  }
  const abs = Math.abs(n);
  if (abs >= 1e9) return formatCompact(n);
  if (abs >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return n.toLocaleString('en-US', { maximumFractionDigits: 8 });
}

export function formatPct(v: number | null | undefined, digits = 2, withSign = true): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '--';
  const n = Number(v);
  const sign = withSign && n > 0 ? '+' : '';
  return `${sign}${n.toFixed(digits)}%`;
}

export function formatSigned(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '--';
  const n = Number(v);
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatMoney(v: number | null | undefined, digits = 2, symbol = '$'): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return '--';
  const n = Number(v);
  const sign = n < 0 ? '-' : '';
  return `${sign}${symbol}${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatUSDT(v: number | null | undefined, digits = 2): string {
  return `${formatNumber(v, digits)} USDT`;
}

export function shortSymbol(symbol: string): string {
  return symbol.replace('-', '/');
}

export function baseOf(symbol: string): string {
  return symbol.split('-')[0] || symbol;
}

export function quoteOf(symbol: string): string {
  return symbol.split('-')[1] || 'USDT';
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatTime(iso: string | number | null | undefined, withDate = false): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  if (!withDate) return time;
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${time}`;
}

export function formatFullTime(iso: string | number | null | undefined): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatDate(iso: string | number | null | undefined): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '--';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '--';
  const diff = Math.max(0, Date.now() - t);
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

export function formatCountdown(targetMs: number | null | undefined): string {
  if (!targetMs) return '--:--:--';
  let diff = targetMs - Date.now();
  if (diff <= 0) diff = 0;
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

export const ORDER_STATUS_LABEL: Record<string, string> = {
  open: '挂单中',
  partial: '部分成交',
  filled: '已成交',
  canceled: '已撤销',
  expired: '已过期',
  rejected: '已拒绝',
};

export const ORDER_STATUS_STYLE: Record<string, string> = {
  open: 'text-accent',
  partial: 'text-info',
  filled: 'text-up',
  canceled: 'text-muted',
  expired: 'text-muted',
  rejected: 'text-down',
};

export const MARKET_TYPE_LABEL: Record<string, string> = {
  spot: '现货',
  leverage: '杠杆',
  futures: '永续',
};

export const LEDGER_TYPE_LABEL: Record<string, string> = {
  initial_bonus: '初始本金',
  reset_bonus: '重置本金',
  deposit: '模拟充值',
  trade_buy: '现货买入',
  trade_sell: '现货卖出',
  margin_lock: '开仓保证金',
  margin_release: '平仓保证金释放',
  margin_add: '追加保证金',
  realized_pnl: '已实现盈亏',
  fee: '手续费',
  funding_fee: '资金费',
  transfer_in: '划入',
  transfer_out: '划出',
  withdrawal: '提现',
  admin_adjust: '管理员调整',
};

export const REASON_LABEL: Record<string, string> = {
  manual: '手动平仓',
  order_close: '订单平仓',
  order_netting: '反向开仓抵扣',
  liquidation: '强制平仓',
  take_profit: '止盈触发',
  stop_loss: '止损触发',
  repay: '还币平仓',
};

export function statusLabel(s: string): string {
  return ORDER_STATUS_LABEL[s] || s;
}

export function isPositive(v: number): boolean {
  return v > 0;
}

export function pnlClass(v: number): string {
  if (v > 0) return 'text-up';
  if (v < 0) return 'text-down';
  return 'text-muted';
}

export function truncateMiddle(s: string, head = 8, tail = 6): string {
  if (s.length <= head + tail + 3) return s;
  return `${s.slice(0, head)}...${s.slice(-tail)}`;
}
