'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickData,
  ColorType,
  CrosshairMode,
  IChartApi,
  ISeriesApi,
  LineData,
  MouseEventParams,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import { Expand, Loader2, Maximize2, Minimize2, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { usePrefsStore } from '@/lib/store/prefs';
import type { Kline, Pair } from '@/lib/types';
import { formatCompact, formatPct, formatPrice } from '@/lib/format';

const INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
type Interval = (typeof INTERVALS)[number];
const INTERVAL_LABEL: Record<Interval, string> = { '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1D' };

function withAlpha(color: string, alpha: number): string {
  const c = color.trim();
  if (c.startsWith('#')) {
    const hex = c.length === 4 ? c.split('').map((x, i) => (i === 0 ? '#' : x + x)).join('') : c;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return c;
}

function calcMA(data: Kline[], period: number, ema = false): LineData[] {
  if (data.length < period) return [];
  const out: LineData[] = [];
  if (!ema) {
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      sum += data[i].close;
      if (i >= period) sum -= data[i - period].close;
      if (i >= period - 1) out.push({ time: Math.floor(data[i].time / 1000) as UTCTimestamp, value: sum / period });
    }
  } else {
    const k = 2 / (period + 1);
    let prev = data.slice(0, period).reduce((s, c) => s + c.close, 0) / period;
    out.push({ time: Math.floor(data[period - 1].time / 1000) as UTCTimestamp, value: prev });
    for (let i = period; i < data.length; i++) {
      prev = data[i].close * k + prev * (1 - k);
      out.push({ time: Math.floor(data[i].time / 1000) as UTCTimestamp, value: prev });
    }
  }
  return out;
}

const MA_COLORS = ['#fcd535', '#4c9aff', '#c084fc', '#fb923c'];
const EMA_COLORS = ['#2dd4bf', '#f472b6', '#a3e635', '#60a5fa'];
const PERIODS = [5, 10, 20, 30];

interface HoverInfo {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ma: (number | null)[];
  ema: (number | null)[];
}

export default function KlineChart({ symbol, pair, ticker }: { symbol: string; pair: Pair; ticker?: { last: number } }) {
  const [interval, setInterval] = useState<Interval>('15m');
  const [candles, setCandles] = useState<Kline[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [source, setSource] = useState('');
  const [indicators, setIndicators] = useState({ ma: true, ema: false, vol: true });
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [chartGen, setChartGen] = useState(0);
  const [reloadTick, setReloadTick] = useState(0);

  const prefs = usePrefsStore((s) => s.prefs);
  const [systemDark, setSystemDark] = useState(true);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const fn = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener?.('change', fn);
    return () => mq.removeEventListener?.('change', fn);
  }, []);
  const resolvedTheme = prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme;

  const wrapRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const maRefs = useRef<ISeriesApi<'Line'>[]>([]);
  const emaRefs = useRef<ISeriesApi<'Line'>[]>([]);
  const dataRef = useRef<Kline[]>([]);
  const maDataRef = useRef<LineData[][]>([]);
  const emaDataRef = useRef<LineData[][]>([]);

  // reset when switching symbol
  useEffect(() => {
    setCandles([]);
    setHover(null);
    setError('');
  }, [symbol]);

  // fetch candles
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    api<{ candles: Kline[]; source: string }>(`/market/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=300`, { auth: false })
      .then((res) => {
        if (!alive) return;
        const list = res.candles || [];
        dataRef.current = list;
        setCandles(list);
        setSource(res.source || '');
        if (list.length === 0) setError('暂无 K 线数据');
      })
      .catch((e) => {
        if (!alive) return;
        setError(e?.message || 'K 线加载失败');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [symbol, interval, reloadTick]);

  const computeIndicatorData = useCallback((list: Kline[]) => {
    maDataRef.current = PERIODS.map((p) => calcMA(list, p, false));
    emaDataRef.current = PERIODS.map((p) => calcMA(list, p, true));
  }, []);

  // create chart (recreated on theme / kline color preference changes)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const styles = getComputedStyle(document.documentElement);
    const css = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
    const up = css('--up', '#00c076');
    const down = css('--down', '#f6465d');
    const line = css('--line', '#242429');
    const text = css('--muted', '#8e8e99');
    const panel = css('--panel', '#121214');
    const precision = Math.min(pair.price_precision, 8);

    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height: el.clientHeight || 320,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: text,
        fontSize: 11,
        fontFamily: "Inter, -apple-system, 'PingFang SC', sans-serif",
      },
      grid: {
        vertLines: { color: withAlpha(line, 0.55) },
        horzLines: { color: withAlpha(line, 0.55) },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: withAlpha(text, 0.5), width: 1, style: 3, labelBackgroundColor: panel },
        horzLine: { color: withAlpha(text, 0.5), width: 1, style: 3, labelBackgroundColor: panel },
      },
      rightPriceScale: {
        borderColor: line,
        scaleMargins: { top: 0.06, bottom: 0.26 },
        minimumWidth: 74,
      },
      timeScale: {
        borderColor: line,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 4,
        barSpacing: 8,
        minBarSpacing: 1.5,
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
      localization: {
        locale: 'zh-CN',
      },
    });
    chartRef.current = chart;

    const candleSeries = chart.addCandlestickSeries({
      upColor: up,
      downColor: down,
      borderVisible: false,
      wickUpColor: up,
      wickDownColor: down,
      priceFormat: { type: 'price', precision, minMove: 1 / Math.pow(10, precision) },
    });
    candleRef.current = candleSeries;

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    volumeRef.current = volumeSeries;

    maRefs.current = PERIODS.map((_, i) =>
      chart.addLineSeries({
        color: MA_COLORS[i],
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      })
    );
    emaRefs.current = PERIODS.map((_, i) =>
      chart.addLineSeries({
        color: EMA_COLORS[i],
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      })
    );

    chart.subscribeCrosshairMove((param: MouseEventParams) => {
      const list = dataRef.current;
      if (!list.length || !param.time || !param.point || param.point.x < 0 || param.point.y < 0) {
        setHover(null);
        return;
      }
      const t = param.time as number;
      const idx = list.findIndex((c) => Math.floor(c.time / 1000) === t);
      if (idx < 0) {
        setHover(null);
        return;
      }
      const c = list[idx];
      setHover({
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
        ma: PERIODS.map((_, i) => {
          const arr = maDataRef.current[i] || [];
          const item = arr.find((d) => (d.time as number) === t);
          return item ? (item.value as number) : null;
        }),
        ema: PERIODS.map((_, i) => {
          const arr = emaDataRef.current[i] || [];
          const item = arr.find((d) => (d.time as number) === t);
          return item ? (item.value as number) : null;
        }),
      });
    });

    const ro = new ResizeObserver(() => {
      if (!containerRef.current || !chartRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      if (w > 0 && h > 0) chartRef.current.applyOptions({ width: w, height: h });
    });
    ro.observe(el);

    setChartGen((g) => g + 1);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volumeRef.current = null;
      maRefs.current = [];
      emaRefs.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedTheme, prefs.kline_color, symbol, pair.price_precision]);

  // push data into chart series
  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleRef.current;
    if (!chart || !candleSeries) return;
    const list = candles;
    dataRef.current = list;
    computeIndicatorData(list);
    const styles = getComputedStyle(document.documentElement);
    const up = styles.getPropertyValue('--up').trim() || '#00c076';
    const down = styles.getPropertyValue('--down').trim() || '#f6465d';
    const cData: CandlestickData[] = list.map((k) => ({
      time: Math.floor(k.time / 1000) as UTCTimestamp,
      open: k.open,
      high: k.high,
      low: k.low,
      close: k.close,
    }));
    candleSeries.setData(cData);
    volumeRef.current?.setData(
      list.map((k) => ({
        time: Math.floor(k.time / 1000) as UTCTimestamp,
        value: k.volume,
        color: k.close >= k.open ? withAlpha(up, 0.34) : withAlpha(down, 0.34),
      }))
    );
    maRefs.current.forEach((s, i) => s.setData(indicators.ma ? maDataRef.current[i] || [] : []));
    emaRefs.current.forEach((s, i) => s.setData(indicators.ema ? emaDataRef.current[i] || [] : []));
    volumeRef.current?.applyOptions({ visible: indicators.vol });
    if (list.length > 0) {
      const from = Math.max(0, list.length - 130);
      chart.timeScale().setVisibleLogicalRange({ from, to: list.length + 4 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, chartGen, indicators.ma, indicators.ema, indicators.vol, computeIndicatorData]);

  // real-time update of the last candle from WebSocket ticker
  const lastPrice = ticker?.last;
  useEffect(() => {
    if (!lastPrice || !candleRef.current || dataRef.current.length === 0) return;
    const list = dataRef.current;
    const last = list[list.length - 1];
    if (!Number.isFinite(lastPrice)) return;
    if (last.close === lastPrice && last.high >= lastPrice && last.low <= lastPrice) return;
    last.close = lastPrice;
    last.high = Math.max(last.high, lastPrice);
    last.low = Math.min(last.low, lastPrice);
    candleRef.current.update({
      time: Math.floor(last.time / 1000) as UTCTimestamp,
      open: last.open,
      high: last.high,
      low: last.low,
      close: last.close,
    });
  }, [lastPrice]);

  // exit fullscreen on ESC
  useEffect(() => {
    if (!fullscreen) return;
    const fn = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [fullscreen]);

  const display = useMemo(() => {
    if (hover) return hover;
    if (!candles.length) return null;
    const c = candles[candles.length - 1];
    return {
      time: c.time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      ma: PERIODS.map((_, i) => {
        const arr = maDataRef.current[i] || [];
        const item = arr[arr.length - 1];
        return item ? (item.value as number) : null;
      }),
      ema: PERIODS.map((_, i) => {
        const arr = emaDataRef.current[i] || [];
        const item = arr[arr.length - 1];
        return item ? (item.value as number) : null;
      }),
    };
  }, [hover, candles]);

  const changePct = display && display.open ? ((display.close - display.open) / display.open) * 100 : 0;
  const changeUp = display ? display.close >= display.open : true;
  const fmtTime = (ms: number) => {
    const d = new Date(ms);
    const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  return (
    <div className={fullscreen ? 'fixed inset-0 z-[95] bg-panel p-3 flex flex-col' : 'flex flex-col h-full min-h-0 bg-panel'}>
      {/* toolbar */}
      <div className="h-10 shrink-0 flex items-center gap-0.5 px-2 border-b border-line overflow-x-auto no-scrollbar">
        {INTERVALS.map((it) => (
          <button
            key={it}
            onClick={() => setInterval(it)}
            className={`h-7 px-2 rounded text-sm num transition-colors ${interval === it ? 'bg-panel3 text-ink font-semibold' : 'text-muted hover:text-ink hover:bg-[var(--hover)]'}`}
          >
            {INTERVAL_LABEL[it]}
          </button>
        ))}
        <span className="w-px h-4 bg-line mx-1.5 shrink-0" />
        <button
          onClick={() => setIndicators((v) => ({ ...v, ma: !v.ma }))}
          className={`h-7 px-2 rounded text-sm transition-colors ${indicators.ma ? 'text-accent bg-accent/10' : 'text-muted hover:text-ink'}`}
        >
          MA
        </button>
        <button
          onClick={() => setIndicators((v) => ({ ...v, ema: !v.ema }))}
          className={`h-7 px-2 rounded text-sm transition-colors ${indicators.ema ? 'text-accent bg-accent/10' : 'text-muted hover:text-ink'}`}
        >
          EMA
        </button>
        <button
          onClick={() => setIndicators((v) => ({ ...v, vol: !v.vol }))}
          className={`h-7 px-2 rounded text-sm transition-colors ${indicators.vol ? 'text-accent bg-accent/10' : 'text-muted hover:text-ink'}`}
        >
          VOL
        </button>
        <span className="w-px h-4 bg-line mx-1.5 shrink-0" />
        <span className="hidden md:inline-flex items-center gap-1 h-7 px-2 text-sm text-muted">
          <Expand size={13} /> 蜡烛图
        </span>
        <div className="flex-1" />
        {source && (
          <span className={`hidden sm:inline text-2xs px-1.5 py-0.5 rounded border mr-1 ${source === 'simulated' ? 'text-accent border-accent/25' : 'text-muted2 border-line'}`}>
            {source === 'simulated' ? '模拟K线' : source === 'okx' ? 'OKX' : source === 'binance' ? 'Binance' : source}
          </span>
        )}
        <button onClick={() => setReloadTick((v) => v + 1)} className="w-7 h-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-[var(--hover)]" title="刷新 K 线">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
        <button onClick={() => setFullscreen((v) => !v)} className="w-7 h-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-[var(--hover)]" title={fullscreen ? '退出全屏' : '全屏图表'}>
          {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
      </div>

      {/* chart area */}
      <div ref={wrapRef} className="relative flex-1 min-h-0">
        <div ref={containerRef} className="absolute inset-0" />
        {display && (
          <div className="absolute left-2.5 top-2 z-10 pointer-events-none text-xs leading-[18px] max-w-[calc(100%-90px)]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="text-muted num">{fmtTime(display.time)}</span>
              <span className="text-muted">开 <span className="text-ink num">{formatPrice(display.open, pair.price_precision)}</span></span>
              <span className="text-muted">高 <span className="text-ink num">{formatPrice(display.high, pair.price_precision)}</span></span>
              <span className="text-muted">低 <span className="text-ink num">{formatPrice(display.low, pair.price_precision)}</span></span>
              <span className="text-muted">收 <span className={`num ${changeUp ? 'text-up' : 'text-down'}`}>{formatPrice(display.close, pair.price_precision)}</span></span>
              <span className={`num ${changeUp ? 'text-up' : 'text-down'}`}>{formatPct(changePct)}</span>
              <span className="text-muted">量 <span className="text-ink num">{formatCompact(display.volume)}</span></span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
              {indicators.ma && PERIODS.map((p, i) => display.ma[i] !== null && (
                <span key={`ma${p}`} style={{ color: MA_COLORS[i] }} className="num">MA{p}: {formatPrice(display.ma[i] as number, pair.price_precision)}</span>
              ))}
              {indicators.ema && PERIODS.map((p, i) => display.ema[i] !== null && (
                <span key={`ema${p}`} style={{ color: EMA_COLORS[i] }} className="num">EMA{p}: {formatPrice(display.ema[i] as number, pair.price_precision)}</span>
              ))}
            </div>
          </div>
        )}
        {loading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-panel/70 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> 正在加载 K 线...</div>
          </div>
        )}
        {!loading && error && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 text-sm text-muted bg-panel">
            <span>{error}</span>
            <button onClick={() => setReloadTick((v) => v + 1)} className="btn btn-outline btn-sm">重新加载</button>
          </div>
        )}
      </div>
    </div>
  );
}
