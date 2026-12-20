"""JSON serializers converting ORM objects / Decimals into API-friendly values."""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Optional

from .models import (
    AdminLog,
    ApiKey,
    Currency,
    LedgerEntry,
    LiquidationLog,
    LoginHistory,
    Order,
    Position,
    ResetLog,
    Trade,
    TradingPair,
    User,
    Watchlist,
    WithdrawalAddress,
)


def f(v: Any) -> Optional[float]:
    if v is None:
        return None
    if isinstance(v, Decimal):
        return float(v)
    return v


def dt(v: Optional[datetime]) -> Optional[str]:
    return v.isoformat() if v else None


def user_dict(u: User, admin: bool = False) -> dict:
    data = {
        "id": u.id,
        "email": u.email,
        "username": u.username,
        "role": u.role,
        "status": u.status,
        "nickname": u.nickname,
        "avatar": u.avatar,
        "bio": u.bio,
        "phone": u.phone,
        "country": u.country,
        "kyc_status": u.kyc_status,
        "google_auth_enabled": bool(u.google_auth_enabled),
        "anti_phishing_code": u.anti_phishing_code,
        "has_fund_password": bool(u.fund_password_hash),
        "preferences": u.preferences or {},
        "created_at": dt(u.created_at),
        "last_login_at": dt(u.last_login_at),
    }
    if admin:
        data.update({
            "fee_override": u.fee_override or {},
            "last_ip": u.last_ip,
            "initial_capital": 100000.0,
        })
    return data


def currency_dict(c: Currency) -> dict:
    return {
        "code": c.code, "name": c.name, "kind": c.kind, "color": c.color,
        "precision": c.precision, "sort_order": c.sort_order, "enabled": bool(c.enabled),
    }


def pair_dict(p: TradingPair) -> dict:
    return {
        "symbol": p.symbol, "base": p.base, "quote": p.quote, "kind": p.kind,
        "price_precision": p.price_precision, "qty_precision": p.qty_precision,
        "min_qty": f(p.min_qty), "min_notional": f(p.min_notional),
        "taker_fee": f(p.taker_fee), "maker_fee": f(p.maker_fee),
        "max_leverage": p.max_leverage, "spot_enabled": bool(p.spot_enabled),
        "leverage_enabled": bool(p.leverage_enabled), "futures_enabled": bool(p.futures_enabled),
        "enabled": bool(p.enabled), "sort_order": p.sort_order, "seed_price": f(p.seed_price),
        "updated_at": dt(p.updated_at),
    }


def order_dict(o: Order) -> dict:
    return {
        "id": o.id, "order_no": o.order_no, "user_id": o.user_id, "symbol": o.symbol,
        "market_type": o.market_type, "side": o.side, "order_type": o.order_type,
        "price": f(o.price), "qty": f(o.qty), "filled_qty": f(o.filled_qty), "avg_price": f(o.avg_price),
        "status": o.status, "fee": f(o.fee), "fee_currency": o.fee_currency,
        "realized_pnl": f(o.realized_pnl), "leverage": o.leverage, "margin_mode": o.margin_mode,
        "reduce_only": bool(o.reduce_only), "tp_price": f(o.tp_price), "sl_price": f(o.sl_price),
        "frozen_amount": f(o.frozen_amount), "frozen_currency": o.frozen_currency,
        "reject_reason": o.reject_reason, "created_at": dt(o.created_at), "updated_at": dt(o.updated_at),
        "filled_at": dt(o.filled_at),
    }


def trade_dict(t: Trade) -> dict:
    return {
        "id": t.id, "trade_no": t.trade_no, "order_id": t.order_id, "user_id": t.user_id,
        "symbol": t.symbol, "market_type": t.market_type, "side": t.side,
        "price": f(t.price), "qty": f(t.qty), "quote_qty": f(t.quote_qty),
        "fee": f(t.fee), "fee_currency": t.fee_currency, "realized_pnl": f(t.realized_pnl),
        "role": t.role, "created_at": dt(t.created_at),
    }


def position_dict(p: Position) -> dict:
    return {
        "id": p.id, "user_id": p.user_id, "symbol": p.symbol, "market_type": p.market_type,
        "side": p.side, "margin_mode": p.margin_mode, "leverage": p.leverage,
        "qty": f(p.qty), "entry_price": f(p.entry_price), "mark_price": f(p.mark_price),
        "margin": f(p.margin), "borrowed": f(p.borrowed), "liq_price": f(p.liq_price),
        "realized_pnl": f(p.realized_pnl), "fee": f(p.fee), "funding_fee": f(p.funding_fee),
        "tp_price": f(p.tp_price), "sl_price": f(p.sl_price), "status": p.status,
        "close_reason": p.close_reason, "opened_at": dt(p.opened_at), "closed_at": dt(p.closed_at),
        "last_funding_at": dt(p.last_funding_at),
    }


def ledger_dict(e: LedgerEntry) -> dict:
    return {
        "id": e.id, "user_id": e.user_id, "account_type": e.account_type, "currency": e.currency,
        "type": e.type, "amount": f(e.amount), "balance_after": f(e.balance_after),
        "ref_id": e.ref_id, "note": e.note, "created_at": dt(e.created_at),
    }


def api_key_dict(k: ApiKey) -> dict:
    return {
        "id": k.id, "label": k.label, "api_key": k.api_key, "secret_preview": k.secret_preview,
        "permissions": k.permissions or [], "ip_whitelist": k.ip_whitelist, "enabled": bool(k.enabled),
        "created_at": dt(k.created_at), "last_used_at": dt(k.last_used_at),
    }


def address_dict(a: WithdrawalAddress) -> dict:
    return {
        "id": a.id, "currency": a.currency, "network": a.network, "address": a.address,
        "label": a.label, "created_at": dt(a.created_at),
    }


def login_dict(h: LoginHistory) -> dict:
    return {
        "id": h.id, "device": h.device, "browser": h.browser, "ip": h.ip,
        "location": h.location, "success": bool(h.success), "created_at": dt(h.created_at),
    }


def admin_log_dict(l: AdminLog) -> dict:
    return {
        "id": l.id, "admin_id": l.admin_id, "admin_name": l.admin_name, "action": l.action,
        "target_type": l.target_type, "target_id": l.target_id, "detail": l.detail or {},
        "ip": l.ip, "created_at": dt(l.created_at),
    }


def reset_log_dict(r: ResetLog) -> dict:
    return {
        "id": r.id, "user_id": r.user_id, "operator": r.operator, "reason": r.reason,
        "snapshot": r.snapshot or {}, "created_at": dt(r.created_at),
    }


def liquidation_dict(l: LiquidationLog) -> dict:
    return {
        "id": l.id, "user_id": l.user_id, "position_id": l.position_id, "symbol": l.symbol,
        "market_type": l.market_type, "side": l.side, "qty": f(l.qty), "price": f(l.price),
        "margin": f(l.margin), "loss": f(l.loss), "reason": l.reason, "created_at": dt(l.created_at),
    }
