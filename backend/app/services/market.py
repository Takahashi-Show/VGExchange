"""Real-time market data service.

Primary source: OKX public REST API (spot tickers / order books / trades / candles).
Fallbacks: Binance public API -> local database cache -> deterministic simulated data.
The service keeps an in-memory snapshot that is pushed to clients through WebSocket.
"""
from __future__ import annotations

import logging
import math
import random
import threading
import time
import zlib
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Optional

import requests
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from ..config import settings
from ..database import SessionLocal
from ..models import KlineCache, MarketSnapshot, TradingPair

logger = logging.getLogger("virtualgold.market")

OKX_BASE = "https://www.okx.com"
BINANCE_BASE = "https://api.binance.com"
BINANCE_FAPI = "https://fapi.binance.com"

INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"]
OKX_BAR = {"1m": "1m", "5m": "5m", "15m": "15m", "1h": "1H", "4h": "4H", "1d": "1D"}
INTERVAL_MS = {
    "1m": 60_000,
    "5m": 300_000,
    "15m": 900_000,
    "1h": 3_600_000,
    "4h": 14_400_000,
    "1d": 86_400_000,
}
KLINE_TTL = {"1m": 8, "5m": 15, "15m": 25, "1h": 45, "4h": 90, "1d": 180}
BINANCE_FUNDING_PREFIX = {"SHIB": "1000SHIB", "PEPE": "1000PEPE", "BONK": "1000BONK", "FLOKI": "1000FLOKI"}


def _f(value: Any, default: float = 0.0) -> float:
    try:
        v = float(value)
        return v if math.isfinite(v) else default
    except (TypeError, ValueError):
        return default


def _iso(ts: Optional[datetime] = None) -> str:
    return (ts or datetime.now(timezone.utc)).isoformat()


def _next_funding_time(now: Optional[datetime] = None) -> int:
    now = now or datetime.now(timezone.utc)
    hours = settings.FUNDING_INTERVAL_HOURS or 8
    base = now.replace(minute=0, second=0, microsecond=0)
    step = max(1, 24 // hours) if hours <= 24 and 24 % hours == 0 else 8
    h = (base.hour // step + 1) * step
    if h >= 24:
        base = base + timedelta(days=1)
        h = 0
    return int(base.replace(hour=h).timestamp() * 1000)


class MarketService:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.pairs: dict[str, TradingPair] = {}
        self.tickers: dict[str, dict] = {}
        self._depth_cache: dict[str, tuple[float, dict]] = {}
        self._trades_cache: dict[str, tuple[float, dict]] = {}
        self._kline_mem: dict[tuple[str, str], tuple[float, list[dict]]] = {}
        self._funding: dict[str, dict] = {}
        self._funding_ts = 0.0
        self._status: dict[str, Any] = {
            "source": "init",
            "degraded": False,
            "message": "行情服务初始化中",
            "last_success_at": None,
            "poll_seconds": settings.MARKET_POLL_SECONDS,
        }
        self._last_snapshot_save = 0.0
        self._session = requests.Session()
        self._session.headers.update({"User-Agent": "VirtualGold-Exchange/1.0 (paper trading game)"})
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._configured = False

    # ------------------------------------------------------------------ setup
    def configure(self) -> None:
        """Load enabled pairs and persisted snapshots. Safe to call again after admin edits."""
        db = SessionLocal()
        try:
            pairs = db.scalars(select(TradingPair).where(TradingPair.enabled == True).order_by(TradingPair.sort_order)).all()  # noqa: E712
            snapshots = {s.symbol: s.payload for s in db.scalars(select(MarketSnapshot)).all()}
        finally:
            db.close()
        with self._lock:
            self.pairs = {p.symbol: p for p in pairs}
            for symbol, pair in self.pairs.items():
                if symbol in self.tickers:
                    continue
                snap = snapshots.get(symbol)
                if snap:
                    self.tickers[symbol] = snap
                else:
                    price = float(pair.seed_price or 1)
                    self.tickers[symbol] = self._base_ticker(symbol, price, price, "seed")
            for symbol in list(self.tickers):
                if symbol not in self.pairs:
                    self.tickers.pop(symbol, None)
            self._configured = True
        logger.info("Market configured with %d pairs", len(self.pairs))

    def _base_ticker(self, symbol: str, last: float, open24h: float, source: str) -> dict:
        pair = self.pairs.get(symbol)
        base, quote = (symbol.split("-") + ["USDT"])[:2]
        return {
            "symbol": symbol,
            "base": pair.base if pair else base,
            "quote": pair.quote if pair else quote,
            "last": last,
            "open24h": open24h,
            "change24h": last - open24h,
            "changePct24h": ((last - open24h) / open24h * 100) if open24h else 0.0,
            "high24h": max(last, open24h),
            "low24h": min(last, open24h),
            "vol24h": 0.0,
            "volQuote24h": 0.0,
            "bid": last * 0.9998,
            "ask": last * 1.0002,
            "bidSz": 0.0,
            "askSz": 0.0,
            "fundingRate": 0.0001,
            "nextFundingTime": _next_funding_time(),
            "source": source,
            "updatedAt": _iso(),
        }

    # --------------------------------------------------------------- lifecycle
    def start(self) -> None:
        if not self._configured:
            self.configure()
        # Synchronous first fetch with short timeout so the UI has real data right away.
        try:
            self.poll_once()
        except Exception as exc:  # pragma: no cover - defensive
            logger.warning("Initial market poll failed: %s", exc)
        if settings.ENABLE_SCHEDULER and self._thread is None:
            self._thread = threading.Thread(target=self._loop, name="market-poller", daemon=True)
            self._thread.start()

    def _loop(self) -> None:
        while not self._stop.is_set():
            started = time.time()
            try:
                self.poll_once()
            except Exception as exc:  # pragma: no cover
                logger.exception("Market poll loop error: %s", exc)
            elapsed = time.time() - started
            self._stop.wait(max(0.5, settings.MARKET_POLL_SECONDS - elapsed))

    def stop(self) -> None:
        self._stop.set()

    # ----------------------------------------------------------------- polling
    def poll_once(self) -> None:
        if not self._configured:
            self.configure()
        ok = self._poll_okx()
        if not ok:
            ok = self._poll_binance()
        if not ok:
            self._simulate_all("公开行情接口暂不可用，当前为模拟兜底行情")
        else:
            # make sure every configured pair has a ticker (new listings / missing symbols)
            with self._lock:
                for symbol in self.pairs:
                    if symbol not in self.tickers:
                        self.tickers[symbol] = self._base_ticker(symbol, float(self.pairs[symbol].seed_price or 1), float(self.pairs[symbol].seed_price or 1), "seed")
                # recompute derived fields
                for t in self.tickers.values():
                    op = t.get("open24h") or t["last"]
                    t["change24h"] = t["last"] - op
                    t["changePct24h"] = (t["change24h"] / op * 100) if op else 0.0
        self._poll_funding()
        with self._lock:
            for symbol, t in self.tickers.items():
                if symbol in self._funding:
                    t["fundingRate"] = self._funding[symbol]["fundingRate"]
                    t["nextFundingTime"] = self._funding[symbol]["nextFundingTime"]
                    t["markPrice"] = self._funding[symbol].get("markPrice", t["last"])
                else:
                    t.setdefault("markPrice", t["last"])
        self._maybe_persist()

    def _poll_okx(self) -> bool:
        try:
            resp = self._session.get(
                f"{OKX_BASE}/api/v5/market/tickers",
                params={"instType": "SPOT"},
                timeout=settings.MARKET_TIMEOUT_SECONDS,
            )
            resp.raise_for_status()
            payload = resp.json()
            if str(payload.get("code")) != "0":
                raise RuntimeError(f"OKX error code {payload.get('code')}: {payload.get('msg')}")
            rows = payload.get("data") or []
            by_id = {r.get("instId"): r for r in rows}
            now = _iso()
            with self._lock:
                missing = []
                for symbol in self.pairs:
                    r = by_id.get(symbol)
                    if not r:
                        missing.append(symbol)
                        continue
                    last = _f(r.get("last"))
                    if last <= 0:
                        missing.append(symbol)
                        continue
                    op = _f(r.get("open24h"), last) or last
                    prev = self.tickers.get(symbol, {})
                    t = {
                        "symbol": symbol,
                        "base": self.pairs[symbol].base,
                        "quote": self.pairs[symbol].quote,
                        "last": last,
                        "open24h": op,
                        "change24h": last - op,
                        "changePct24h": ((last - op) / op * 100) if op else 0.0,
                        "high24h": _f(r.get("high24h"), last),
                        "low24h": _f(r.get("low24h"), last),
                        "vol24h": _f(r.get("vol24h")),
                        "volQuote24h": _f(r.get("volCcy24h")),
                        "bid": _f(r.get("bidPx"), last),
                        "ask": _f(r.get("askPx"), last),
                        "bidSz": _f(r.get("bidSz")),
                        "askSz": _f(r.get("askSz")),
                        "fundingRate": prev.get("fundingRate", 0.0001),
                        "nextFundingTime": prev.get("nextFundingTime", _next_funding_time()),
                        "markPrice": last,
                        "source": "okx",
                        "updatedAt": now,
                    }
                    if t["bid"] <= 0:
                        t["bid"] = last * 0.9998
                    if t["ask"] <= 0:
                        t["ask"] = last * 1.0002
                    self.tickers[symbol] = t
                for symbol in missing:
                    self._simulate_symbol(symbol, preserve_source=True)
                self._status = {
                    "source": "okx",
                    "degraded": bool(missing),
                    "message": "OKX 实时行情" if not missing else "部分币种使用本地缓存/模拟兜底",
                    "last_success_at": now,
                    "poll_seconds": settings.MARKET_POLL_SECONDS,
                }
            return True
        except Exception as exc:
            logger.warning("OKX ticker fetch failed: %s", exc)
            return False

    def _poll_binance(self) -> bool:
        try:
            resp = self._session.get(f"{BINANCE_BASE}/api/v3/ticker/24hr", timeout=settings.MARKET_TIMEOUT_SECONDS)
            resp.raise_for_status()
            rows = resp.json()
            by_symbol = {r.get("symbol"): r for r in rows}
            now = _iso()
            with self._lock:
                got = 0
                for symbol, pair in self.pairs.items():
                    r = by_symbol.get(f"{pair.base}{pair.quote}")
                    if not r:
                        continue
                    last = _f(r.get("lastPrice"))
                    if last <= 0:
                        continue
                    op = _f(r.get("openPrice"), last) or last
                    prev = self.tickers.get(symbol, {})
                    self.tickers[symbol] = {
                        "symbol": symbol,
                        "base": pair.base,
                        "quote": pair.quote,
                        "last": last,
                        "open24h": op,
                        "change24h": last - op,
                        "changePct24h": _f(r.get("priceChangePercent")),
                        "high24h": _f(r.get("highPrice"), last),
                        "low24h": _f(r.get("lowPrice"), last),
                        "vol24h": _f(r.get("volume")),
                        "volQuote24h": _f(r.get("quoteVolume")),
                        "bid": _f(r.get("bidPrice"), last),
                        "ask": _f(r.get("askPrice"), last),
                        "bidSz": _f(r.get("bidQty")),
                        "askSz": _f(r.get("askQty")),
                        "fundingRate": prev.get("fundingRate", 0.0001),
                        "nextFundingTime": prev.get("nextFundingTime", _next_funding_time()),
                        "markPrice": last,
                        "source": "binance",
                        "updatedAt": now,
                    }
                    got += 1
                if got == 0:
                    return False
                for symbol in self.pairs:
                    if self.tickers.get(symbol, {}).get("source") not in ("binance",):
                        self._simulate_symbol(symbol)
                self._status = {
                    "source": "binance",
                    "degraded": True,
                    "message": "OKX 接口不可用，已切换至 Binance 备用数据源",
                    "last_success_at": now,
                    "poll_seconds": settings.MARKET_POLL_SECONDS,
                }
            return True
        except Exception as exc:
            logger.warning("Binance ticker fetch failed: %s", exc)
            return False

    def _simulate_symbol(self, symbol: str, preserve_source: bool = False) -> None:
        pair = self.pairs.get(symbol)
        if not pair:
            return
        prev = self.tickers.get(symbol)
        if not prev:
            price = float(pair.seed_price or 1)
            prev = self._base_ticker(symbol, price, price * 0.985, "seed")
        rnd = random.Random()
        last_prev = float(prev.get("last") or pair.seed_price or 1)
        drift = rnd.gauss(0, 0.00035)
        last = max(last_prev * (1 + drift), 1e-12)
        op = float(prev.get("open24h") or last)
        high = max(float(prev.get("high24h") or last), last)
        low = min(float(prev.get("low24h") or last), last)
        vol = float(prev.get("vol24h") or 0) * (1 + rnd.uniform(0, 0.002))
        quote_vol = float(prev.get("volQuote24h") or vol * last) * (1 + rnd.uniform(0, 0.002))
        spread = rnd.uniform(0.0001, 0.0005)
        t = {
            "symbol": symbol,
            "base": pair.base,
            "quote": pair.quote,
            "last": last,
            "open24h": op,
            "change24h": last - op,
            "changePct24h": ((last - op) / op * 100) if op else 0.0,
            "high24h": high,
            "low24h": low,
            "vol24h": vol,
            "volQuote24h": quote_vol,
            "bid": last * (1 - spread),
            "ask": last * (1 + spread),
            "bidSz": rnd.uniform(0.5, 30) / max(last, 1e-6) if last > 1 else rnd.uniform(1000, 9000000),
            "askSz": rnd.uniform(0.5, 30) / max(last, 1e-6) if last > 1 else rnd.uniform(1000, 9000000),
            "fundingRate": prev.get("fundingRate", 0.0001),
            "nextFundingTime": prev.get("nextFundingTime", _next_funding_time()),
            "markPrice": last,
            "source": "simulated",
            "updatedAt": _iso(),
        }
        self.tickers[symbol] = t

    def _simulate_all(self, message: str) -> None:
        with self._lock:
            for symbol in self.pairs:
                self._simulate_symbol(symbol)
            self._status = {
                "source": "simulated",
                "degraded": True,
                "message": message,
                "last_success_at": self._status.get("last_success_at"),
                "poll_seconds": settings.MARKET_POLL_SECONDS,
            }

    def _poll_funding(self) -> None:
        if time.time() - self._funding_ts < 30:
            return
        self._funding_ts = time.time()
        try:
            resp = self._session.get(f"{BINANCE_FAPI}/fapi/v1/premiumIndex", timeout=4)
            resp.raise_for_status()
            rows = resp.json()
            by_symbol = {r.get("symbol"): r for r in rows if isinstance(r, dict)}
            out: dict[str, dict] = {}
            for symbol, pair in self.pairs.items():
                prefix = BINANCE_FUNDING_PREFIX.get(pair.base, pair.base)
                r = by_symbol.get(f"{prefix}{pair.quote}") or by_symbol.get(f"{pair.base}{pair.quote}")
                if r:
                    out[symbol] = {
                        "fundingRate": _f(r.get("lastFundingRate"), 0.0001),
                        "nextFundingTime": int(_f(r.get("nextFundingTime"), _next_funding_time())),
                        "markPrice": _f(r.get("markPrice"), 0.0) or None,
                    }
            if out:
                with self._lock:
                    self._funding = out
        except Exception as exc:
            logger.debug("Funding fetch failed (using synthetic): %s", exc)

    def _maybe_persist(self) -> None:
        now = time.time()
        if now - self._last_snapshot_save < 15:
            return
        self._last_snapshot_save = now
        with self._lock:
            rows = [dict(v) for v in self.tickers.values()]
        if not rows:
            return
        db = SessionLocal()
        try:
            for row in rows:
                stmt = pg_insert(MarketSnapshot).values(symbol=row["symbol"], payload=row, updated_at=datetime.now(timezone.utc))
                stmt = stmt.on_conflict_do_update(index_elements=[MarketSnapshot.symbol], set_={"payload": stmt.excluded.payload, "updated_at": stmt.excluded.updated_at})
                db.execute(stmt)
            db.commit()
        except Exception as exc:
            db.rollback()
            logger.warning("Persist market snapshot failed: %s", exc)
        finally:
            db.close()

    # ------------------------------------------------------------------ getters
    def status(self) -> dict:
        with self._lock:
            return dict(self._status)

    def get_tickers(self, symbols: Optional[list[str]] = None) -> list[dict]:
        with self._lock:
            if symbols:
                return [dict(self.tickers[s]) for s in symbols if s in self.tickers]
            ordered = [s for s in self.pairs if s in self.tickers]
            return [dict(self.tickers[s]) for s in ordered]

    def get_ticker(self, symbol: str) -> Optional[dict]:
        with self._lock:
            t = self.tickers.get(symbol)
            return dict(t) if t else None

    def get_price(self, symbol: str) -> Decimal:
        t = self.get_ticker(symbol)
        if t and t.get("last"):
            return Decimal(str(t["last"]))
        pair = self.pairs.get(symbol)
        return Decimal(str(pair.seed_price if pair else 1))

    def get_funding_rate(self, symbol: str) -> float:
        t = self.get_ticker(symbol)
        return float(t.get("fundingRate", 0.0001)) if t else 0.0001

    def get_sparklines(self, points: int = 40) -> dict[str, list[float]]:
        """Deterministic 24h mini trend derived from each ticker's open/high/low/last."""
        out: dict[str, list[float]] = {}
        with self._lock:
            tickers = [dict(v) for v in self.tickers.values()]
        for t in tickers:
            sym = t["symbol"]
            op, last, high, low = float(t["open24h"]), float(t["last"]), float(t["high24h"]), float(t["low24h"])
            seed = zlib.crc32(f"{sym}-{datetime.now(timezone.utc).strftime('%Y%m%d%H')}".encode())
            rnd = random.Random(seed)
            vals = []
            for i in range(points):
                x = i / (points - 1)
                trend = op + (last - op) * x
                wave = math.sin(x * math.pi) * (high - low) * 0.35 * (0.4 + rnd.random() * 0.6)
                noise = (rnd.random() - 0.5) * (high - low) * 0.25
                vals.append(max(low, min(high, trend + wave + noise)))
            vals[0] = op
            vals[-1] = last
            out[sym] = vals
        return out

    # -------------------------------------------------------------------- depth
    def get_depth(self, symbol: str, limit: int = 20) -> dict:
        now = time.time()
        cached = self._depth_cache.get(symbol)
        if cached and now - cached[0] < 1.2:
            return cached[1]
        result = None
        try:
            resp = self._session.get(
                f"{OKX_BASE}/api/v5/market/books",
                params={"instId": symbol, "sz": min(max(limit, 5), 50)},
                timeout=3.5,
            )
            resp.raise_for_status()
            payload = resp.json()
            if str(payload.get("code")) == "0" and payload.get("data"):
                book = payload["data"][0]
                bids = [[_f(x[0]), _f(x[1]), int(_f(x[3], 1))] for x in book.get("bids", []) if _f(x[0]) > 0]
                asks = [[_f(x[0]), _f(x[1]), int(_f(x[3], 1))] for x in book.get("asks", []) if _f(x[0]) > 0]
                result = {"symbol": symbol, "bids": bids, "asks": asks, "ts": int(book.get("ts") or time.time() * 1000), "source": "okx"}
        except Exception as exc:
            logger.debug("Depth fetch failed for %s: %s", symbol, exc)
        if not result:
            result = self._synthetic_depth(symbol, limit)
        self._depth_cache[symbol] = (now, result)
        return result

    def _synthetic_depth(self, symbol: str, limit: int) -> dict:
        t = self.get_ticker(symbol) or {"last": 1.0, "bid": 0.999, "ask": 1.001}
        last = float(t["last"])
        pair = self.pairs.get(symbol)
        tick = 10 ** (-(pair.price_precision if pair else 4))
        rnd = random.Random(zlib.crc32(f"{symbol}-{int(time.time() // 2)}".encode()))
        bids, asks = [], []
        for i in range(limit):
            bp = max(last - tick * (i + 1) - (last * 0.00005), tick)
            ap = last + tick * (i + 1) + (last * 0.00005)
            base_size = 80000 / max(last, 1e-8) if last > 1 else 2_000_000_000
            bids.append([bp, base_size * (0.25 + rnd.random() * 0.9) * (1 + i * 0.12), rnd.randint(1, 20)])
            asks.append([ap, base_size * (0.25 + rnd.random() * 0.9) * (1 + i * 0.12), rnd.randint(1, 20)])
        return {"symbol": symbol, "bids": bids, "asks": asks, "ts": int(time.time() * 1000), "source": "simulated"}

    # ------------------------------------------------------------------- trades
    def get_trades(self, symbol: str, limit: int = 40) -> dict:
        now = time.time()
        cached = self._trades_cache.get(symbol)
        if cached and now - cached[0] < 1.2:
            return cached[1]
        result = None
        try:
            resp = self._session.get(
                f"{OKX_BASE}/api/v5/market/trades",
                params={"instId": symbol, "limit": min(max(limit, 10), 100)},
                timeout=3.5,
            )
            resp.raise_for_status()
            payload = resp.json()
            if str(payload.get("code")) == "0" and payload.get("data"):
                rows = []
                for x in payload["data"]:
                    rows.append({
                        "id": str(x.get("tradeId", "")),
                        "price": _f(x.get("px")),
                        "qty": _f(x.get("sz")),
                        "side": x.get("side", "buy"),
                        "ts": int(_f(x.get("ts"), time.time() * 1000)),
                    })
                rows.sort(key=lambda r: r["ts"], reverse=True)
                result = {"symbol": symbol, "trades": rows[:limit], "source": "okx"}
        except Exception as exc:
            logger.debug("Trades fetch failed for %s: %s", symbol, exc)
        if not result:
            result = self._synthetic_trades(symbol, limit)
        self._trades_cache[symbol] = (now, result)
        return result

    def _synthetic_trades(self, symbol: str, limit: int) -> dict:
        t = self.get_ticker(symbol) or {"last": 1.0}
        last = float(t["last"])
        pair = self.pairs.get(symbol)
        tick = 10 ** (-(pair.price_precision if pair else 4))
        rnd = random.Random(zlib.crc32(f"{symbol}-{int(time.time() // 1.5)}".encode()))
        now_ms = int(time.time() * 1000)
        rows = []
        for i in range(limit):
            side = "buy" if rnd.random() > 0.48 else "sell"
            px = last + tick * rnd.randint(-4, 4)
            size = (rnd.uniform(200, 25000) / max(last, 1e-8)) if last > 1 else rnd.uniform(1e6, 2e9)
            rows.append({"id": f"sim-{now_ms}-{i}", "price": max(px, tick), "qty": size, "side": side, "ts": now_ms - i * rnd.randint(150, 1800)})
        return {"symbol": symbol, "trades": rows, "source": "simulated"}

    # ------------------------------------------------------------------ klines
    def get_klines(self, symbol: str, interval: str = "1m", limit: int = 300) -> list[dict]:
        if interval not in INTERVALS:
            interval = "1m"
        key = (symbol, interval)
        now = time.time()
        cached = self._kline_mem.get(key)
        if cached and now - cached[0] < KLINE_TTL[interval] and len(cached[1]) >= min(limit, 300):
            return cached[1][-limit:]
        rows = self._fetch_okx_klines(symbol, interval, 300)
        if not rows:
            rows = self._fetch_binance_klines(symbol, interval, 300)
        if rows:
            rows.sort(key=lambda r: r["time"])
            self._persist_klines(symbol, interval, rows)
        else:
            rows = self._load_klines_db(symbol, interval, limit)
            if len(rows) < 20:
                rows = self._synthetic_klines(symbol, interval, max(limit, 200))
        self._kline_mem[key] = (now, rows)
        return rows[-limit:]

    def _fetch_okx_klines(self, symbol: str, interval: str, limit: int) -> list[dict]:
        try:
            resp = self._session.get(
                f"{OKX_BASE}/api/v5/market/candles",
                params={"instId": symbol, "bar": OKX_BAR[interval], "limit": limit},
                timeout=4,
            )
            resp.raise_for_status()
            payload = resp.json()
            if str(payload.get("code")) != "0":
                return []
            rows = []
            for c in payload.get("data") or []:
                rows.append({
                    "time": int(_f(c[0])),
                    "open": _f(c[1]),
                    "high": _f(c[2]),
                    "low": _f(c[3]),
                    "close": _f(c[4]),
                    "volume": _f(c[5]),
                })
            rows.sort(key=lambda r: r["time"])
            return [r for r in rows if r["open"] > 0 and r["close"] > 0]
        except Exception as exc:
            logger.debug("OKX klines failed for %s %s: %s", symbol, interval, exc)
            return []

    def _fetch_binance_klines(self, symbol: str, interval: str, limit: int) -> list[dict]:
        pair = self.pairs.get(symbol)
        if not pair:
            return []
        try:
            resp = self._session.get(
                f"{BINANCE_BASE}/api/v3/klines",
                params={"symbol": f"{pair.base}{pair.quote}", "interval": interval, "limit": min(limit, 1000)},
                timeout=4,
            )
            resp.raise_for_status()
            rows = []
            for c in resp.json():
                rows.append({
                    "time": int(c[0]),
                    "open": _f(c[1]),
                    "high": _f(c[2]),
                    "low": _f(c[3]),
                    "close": _f(c[4]),
                    "volume": _f(c[5]),
                })
            return rows
        except Exception as exc:
            logger.debug("Binance klines failed for %s %s: %s", symbol, interval, exc)
            return []

    def _persist_klines(self, symbol: str, interval: str, rows: list[dict]) -> None:
        db = SessionLocal()
        try:
            for r in rows:
                stmt = pg_insert(KlineCache).values(
                    symbol=symbol, interval=interval, open_time=r["time"],
                    open=r["open"], high=r["high"], low=r["low"], close=r["close"], volume=r["volume"],
                )
                stmt = stmt.on_conflict_do_update(
                    index_elements=[KlineCache.symbol, KlineCache.interval, KlineCache.open_time],
                    set_={k: getattr(stmt.excluded, k) for k in ("open", "high", "low", "close", "volume")},
                )
                db.execute(stmt)
            db.commit()
        except Exception as exc:
            db.rollback()
            logger.debug("Persist klines failed: %s", exc)
        finally:
            db.close()

    def _load_klines_db(self, symbol: str, interval: str, limit: int) -> list[dict]:
        db = SessionLocal()
        try:
            rows = db.scalars(
                select(KlineCache)
                .where(KlineCache.symbol == symbol, KlineCache.interval == interval)
                .order_by(KlineCache.open_time.desc())
                .limit(limit)
            ).all()
            out = [{
                "time": int(r.open_time), "open": float(r.open), "high": float(r.high),
                "low": float(r.low), "close": float(r.close), "volume": float(r.volume),
            } for r in rows]
            out.sort(key=lambda x: x["time"])
            return out
        except Exception as exc:
            logger.debug("Load klines failed: %s", exc)
            return []
        finally:
            db.close()

    def _synthetic_klines(self, symbol: str, interval: str, limit: int) -> list[dict]:
        """Generate a plausible historical series ending at the current market price."""
        step = INTERVAL_MS[interval]
        now_ms = int(time.time() * 1000)
        end = now_ms - (now_ms % step)
        last = float(self.get_price(symbol))
        pair = self.pairs.get(symbol)
        vol_scale = {"1m": 0.0012, "5m": 0.0025, "15m": 0.004, "1h": 0.008, "4h": 0.016, "1d": 0.03}[interval]
        seed = zlib.crc32(f"{symbol}-{interval}-{end // step}".encode())
        rnd = random.Random(seed)
        # random walk forward then scale so that final close equals current price
        price = last * (0.8 + rnd.random() * 0.4)
        raw: list[dict] = []
        for i in range(limit):
            o = price
            ret = rnd.gauss(0, vol_scale)
            c = max(o * (1 + ret), 1e-12)
            wick = abs(rnd.gauss(0, vol_scale * 0.6))
            h = max(o, c) * (1 + wick)
            low = min(o, c) * (1 - wick)
            vol = (rnd.random() ** 2) * (50000 / max(last, 1e-9) if last > 1 else 5e8)
            raw.append({"time": end - (limit - 1 - i) * step, "open": o, "high": h, "low": low, "close": c, "volume": vol})
            price = c
        factor = last / raw[-1]["close"] if raw[-1]["close"] else 1.0
        for r in raw:
            r["open"] *= factor
            r["high"] *= factor
            r["low"] *= factor
            r["close"] *= factor
        raw[-1]["close"] = last
        raw[-1]["high"] = max(raw[-1]["high"], last)
        raw[-1]["low"] = min(raw[-1]["low"], last)
        return raw


market = MarketService()
