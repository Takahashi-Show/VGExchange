"""Public market data, kline, depth, trades and platform configuration endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import Currency, SystemConfig, TradingPair
from ..serializers import currency_dict, pair_dict
from ..services.market import INTERVALS, market

router = APIRouter(prefix="/api/v1", tags=["market"])


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db_ok = True
    try:
        db.execute(select(1))
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "db": db_ok,
        "market": market.status(),
        "time": market.status().get("last_success_at"),
    }


@router.get("/public/config")
def public_config(db: Session = Depends(get_db)):
    rows = {c.key: c.value for c in db.scalars(select(SystemConfig)).all()}
    return {
        "app_name": settings.APP_NAME,
        "initial_capital": float(rows.get("initial_capital", settings.INITIAL_CAPITAL)),
        "taker_fee": float(rows.get("taker_fee", settings.TAKER_FEE)),
        "maker_fee": float(rows.get("maker_fee", settings.MAKER_FEE)),
        "futures_taker_fee": float(rows.get("futures_taker_fee", settings.FUTURES_TAKER_FEE)),
        "futures_maker_fee": float(rows.get("futures_maker_fee", settings.FUTURES_MAKER_FEE)),
        "maintenance_margin_rate": float(rows.get("maintenance_margin_rate", settings.MAINTENANCE_MARGIN_RATE)),
        "max_leverage": int(rows.get("max_leverage", settings.MAX_LEVERAGE)),
        "max_leverage_spot": int(rows.get("max_leverage_spot", settings.MAX_LEVERAGE_SPOT)),
        "funding_interval_hours": int(rows.get("funding_interval_hours", settings.FUNDING_INTERVAL_HOURS)),
        "allow_virtual_deposit": bool(rows.get("allow_virtual_deposit", settings.ALLOW_VIRTUAL_DEPOSIT)),
        "site_announcement": rows.get("site_announcement", ""),
        "market_source": rows.get("market_source", settings.MARKET_SOURCE),
    }


@router.get("/market/pairs")
def pairs(db: Session = Depends(get_db)):
    rows = db.scalars(select(TradingPair).order_by(TradingPair.sort_order)).all()
    return {"pairs": [pair_dict(p) for p in rows]}


@router.get("/market/currencies")
def currencies(db: Session = Depends(get_db)):
    rows = db.scalars(select(Currency).order_by(Currency.sort_order)).all()
    return {"currencies": [currency_dict(c) for c in rows]}


@router.get("/market/tickers")
def tickers():
    return {"tickers": market.get_tickers(), "status": market.status(), "intervals": INTERVALS}


@router.get("/market/tickers/{symbol}")
def ticker(symbol: str):
    t = market.get_ticker(symbol.upper())
    if not t:
        raise HTTPException(status_code=404, detail="交易对不存在")
    return {"ticker": t, "status": market.status()}


@router.get("/market/sparklines")
def sparklines(points: int = Query(40, ge=10, le=100)):
    return {"sparklines": market.get_sparklines(points), "status": market.status()}


@router.get("/market/klines")
def klines(
    symbol: str = Query(..., min_length=3, max_length=32),
    interval: str = Query("1m"),
    limit: int = Query(300, ge=20, le=500),
):
    symbol = symbol.upper()
    if interval not in INTERVALS:
        raise HTTPException(status_code=400, detail="不支持的 K 线周期")
    if not market.get_ticker(symbol):
        raise HTTPException(status_code=404, detail="交易对不存在")
    rows = market.get_klines(symbol, interval, limit)
    return {"symbol": symbol, "interval": interval, "candles": rows, "source": market.status().get("source")}


@router.get("/market/depth")
def depth(symbol: str = Query(..., min_length=3, max_length=32), limit: int = Query(20, ge=5, le=50)):
    symbol = symbol.upper()
    if not market.get_ticker(symbol):
        raise HTTPException(status_code=404, detail="交易对不存在")
    return market.get_depth(symbol, limit)


@router.get("/market/trades")
def trades(symbol: str = Query(..., min_length=3, max_length=32), limit: int = Query(40, ge=10, le=100)):
    symbol = symbol.upper()
    if not market.get_ticker(symbol):
        raise HTTPException(status_code=404, detail="交易对不存在")
    return market.get_trades(symbol, limit)


@router.get("/market/futures")
def futures_board(db: Session = Depends(get_db)):
    """Futures board: perp-eligible pairs enriched with funding and mark price."""
    pair_rows = db.scalars(
        select(TradingPair).where(TradingPair.enabled == True, TradingPair.futures_enabled == True).order_by(TradingPair.sort_order)  # noqa: E712
    ).all()
    out = []
    for p in pair_rows:
        t = market.get_ticker(p.symbol)
        if not t:
            continue
        out.append({
            "symbol": p.symbol, "base": p.base, "quote": p.quote, "kind": p.kind, "max_leverage": p.max_leverage,
            "last": t["last"], "markPrice": t.get("markPrice", t["last"]), "changePct24h": t["changePct24h"],
            "high24h": t["high24h"], "low24h": t["low24h"], "volQuote24h": t["volQuote24h"],
            "fundingRate": t.get("fundingRate", 0.0001), "nextFundingTime": t.get("nextFundingTime"),
            "source": t.get("source"), "updatedAt": t.get("updatedAt"),
        })
    return {"pairs": out, "status": market.status()}
