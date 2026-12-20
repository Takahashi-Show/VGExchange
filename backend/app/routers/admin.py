"""Administrator back-office API: dashboard, users, orders, ledger, pairs, configs, logs and exports."""
from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import client_ip, get_current_admin
from ..models import (
    AdminLog,
    ApiKey,
    Balance,
    Currency,
    LedgerEntry,
    LiquidationLog,
    Order,
    Position,
    ResetLog,
    SystemConfig,
    Trade,
    TradingPair,
    User,
)
from ..serializers import (
    admin_log_dict,
    currency_dict,
    ledger_dict,
    liquidation_dict,
    order_dict,
    pair_dict,
    position_dict,
    reset_log_dict,
    trade_dict,
    user_dict,
)
from ..services import trading
from ..services.market import market
from ..services.trading import TradeError
from .account import reset_user_account

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

CONFIG_KEYS = {
    "taker_fee", "maker_fee", "futures_taker_fee", "futures_maker_fee", "maintenance_margin_rate",
    "initial_capital", "max_leverage", "max_leverage_spot", "funding_interval_hours",
    "max_order_notional", "allow_virtual_deposit", "market_source", "site_announcement",
}
INT_KEYS = {"max_leverage", "max_leverage_spot", "funding_interval_hours"}
DECIMAL_KEYS = {"taker_fee", "maker_fee", "futures_taker_fee", "futures_maker_fee", "maintenance_margin_rate", "initial_capital", "max_order_notional"}


def log_admin(db: Session, admin: User, request: Request, action: str, target_type: Optional[str] = None, target_id: Any = None, detail: Optional[dict] = None) -> None:
    db.add(AdminLog(
        admin_id=admin.id, admin_name=admin.username, action=action, target_type=target_type,
        target_id=str(target_id) if target_id is not None else None, detail=detail or {}, ip=client_ip(request),
    ))


def _parse_dt(value: Optional[str], end: bool = False) -> Optional[datetime]:
    if not value:
        return None
    try:
        s = value.strip().replace("Z", "+00:00")
        if len(s) == 10:
            d = datetime.fromisoformat(s)
            d = d.replace(tzinfo=timezone.utc)
            if end:
                d = d + timedelta(days=1) - timedelta(microseconds=1)
            return d
        d = datetime.fromisoformat(s)
        if d.tzinfo is None:
            d = d.replace(tzinfo=timezone.utc)
        return d
    except ValueError:
        return None


def _page(limit: int, offset: int) -> tuple[int, int]:
    return min(max(limit, 1), 200), max(offset, 0)


def _csv_response(filename: str, headers: list[str], rows: list[list[Any]]) -> Response:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for r in rows:
        writer.writerow(r)
    content = "\ufeff" + buf.getvalue()
    return Response(content=content.encode("utf-8"), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="{filename}"'})


# --------------------------------------------------------------- runtime config
def apply_runtime_config(db: Session, sync_pair_fees: bool = False) -> None:
    rows = {c.key: c.value for c in db.scalars(select(SystemConfig)).all()}
    if "taker_fee" in rows:
        settings.TAKER_FEE = Decimal(str(rows["taker_fee"]))
        if sync_pair_fees:
            for p in db.scalars(select(TradingPair)).all():
                p.taker_fee = settings.TAKER_FEE
    if "maker_fee" in rows:
        settings.MAKER_FEE = Decimal(str(rows["maker_fee"]))
        if sync_pair_fees:
            for p in db.scalars(select(TradingPair)).all():
                p.maker_fee = settings.MAKER_FEE
    if "futures_taker_fee" in rows:
        settings.FUTURES_TAKER_FEE = Decimal(str(rows["futures_taker_fee"]))
    if "futures_maker_fee" in rows:
        settings.FUTURES_MAKER_FEE = Decimal(str(rows["futures_maker_fee"]))
    if "maintenance_margin_rate" in rows:
        settings.MAINTENANCE_MARGIN_RATE = Decimal(str(rows["maintenance_margin_rate"]))
    if "initial_capital" in rows:
        settings.INITIAL_CAPITAL = Decimal(str(rows["initial_capital"]))
    if "max_leverage" in rows:
        settings.MAX_LEVERAGE = int(rows["max_leverage"])
    if "max_leverage_spot" in rows:
        settings.MAX_LEVERAGE_SPOT = int(rows["max_leverage_spot"])
    if "funding_interval_hours" in rows:
        settings.FUNDING_INTERVAL_HOURS = int(rows["funding_interval_hours"])
    if "max_order_notional" in rows:
        settings.MAX_ORDER_NOTIONAL = Decimal(str(rows["max_order_notional"]))
    if "allow_virtual_deposit" in rows:
        settings.ALLOW_VIRTUAL_DEPOSIT = bool(rows["allow_virtual_deposit"])
    if "market_source" in rows:
        settings.MARKET_SOURCE = str(rows["market_source"])
    db.commit()


# ---------------------------------------------------------------------- stats
@router.get("/stats")
def stats(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    day_ago = now - timedelta(days=1)
    week_ago = now - timedelta(days=7)
    total_users = db.scalar(select(func.count(User.id)).where(User.role == "user")) or 0
    active_users = db.scalar(select(func.count(User.id)).where(User.role == "user", User.last_login_at >= day_ago)) or 0
    frozen_users = db.scalar(select(func.count(User.id)).where(User.role == "user", User.status == "frozen")) or 0
    new_users_7d = db.scalar(select(func.count(User.id)).where(User.role == "user", User.created_at >= week_ago)) or 0
    orders_total = db.scalar(select(func.count(Order.id))) or 0
    orders_24h = db.scalar(select(func.count(Order.id)).where(Order.created_at >= day_ago)) or 0
    open_orders = db.scalar(select(func.count(Order.id)).where(Order.status.in_(["open", "partial"]))) or 0
    trades_total = db.scalar(select(func.count(Trade.id))) or 0
    volume_total = db.scalar(select(func.coalesce(func.sum(Trade.quote_qty), 0))) or 0
    volume_24h = db.scalar(select(func.coalesce(func.sum(Trade.quote_qty), 0)).where(Trade.created_at >= day_ago)) or 0
    open_pos = db.scalars(select(Position).where(Position.status == "open")).all()
    position_notional = sum((float((p.mark_price or p.entry_price) * p.qty) for p in open_pos), 0.0)
    liquidations = db.scalar(select(func.count(LiquidationLog.id))) or 0
    ledger_total = db.scalar(select(func.count(LedgerEntry.id))) or 0

    # 7-day volume series
    vol_rows = db.execute(
        select(func.date_trunc("day", Trade.created_at).label("d"), func.coalesce(func.sum(Trade.quote_qty), 0), func.count(Trade.id))
        .where(Trade.created_at >= week_ago - timedelta(days=1)).group_by("d").order_by("d")
    ).all()
    vol_map = {r[0].date().isoformat(): {"volume": float(r[1]), "trades": int(r[2])} for r in vol_rows if r[0]}
    user_rows = db.execute(
        select(func.date_trunc("day", User.created_at).label("d"), func.count(User.id))
        .where(User.created_at >= week_ago - timedelta(days=1), User.role == "user").group_by("d").order_by("d")
    ).all()
    user_map = {r[0].date().isoformat(): int(r[1]) for r in user_rows if r[0]}
    series = []
    for i in range(6, -1, -1):
        d = (now - timedelta(days=i)).date().isoformat()
        series.append({"date": d, "label": d[5:], "volume": vol_map.get(d, {}).get("volume", 0.0), "trades": vol_map.get(d, {}).get("trades", 0), "new_users": user_map.get(d, 0)})

    top_rows = db.execute(
        select(Trade.symbol, func.coalesce(func.sum(Trade.quote_qty), 0).label("v"), func.count(Trade.id))
        .group_by(Trade.symbol).order_by(desc("v")).limit(6)
    ).all()
    top_pairs = [{"symbol": r[0], "volume": float(r[1]), "trades": int(r[2])} for r in top_rows]

    recent_orders = db.scalars(select(Order).order_by(Order.created_at.desc()).limit(8)).all()
    recent_trades = db.scalars(select(Trade).order_by(Trade.created_at.desc()).limit(8)).all()
    return {
        "totals": {
            "total_users": total_users, "active_users": active_users, "frozen_users": frozen_users,
            "new_users_7d": new_users_7d, "orders_total": orders_total, "orders_24h": orders_24h,
            "open_orders": open_orders, "trades_total": trades_total, "volume_total": float(volume_total),
            "volume_24h": float(volume_24h), "open_positions": len(open_pos), "position_notional": position_notional,
            "liquidations": liquidations, "ledger_total": ledger_total,
        },
        "series": series, "top_pairs": top_pairs,
        "recent_orders": [order_dict(o) for o in recent_orders],
        "recent_trades": [trade_dict(t) for t in recent_trades],
        "system": {
            "market": market.status(),
            "scheduler": settings.ENABLE_SCHEDULER,
            "db": "connected",
            "server_time": now.isoformat(),
            "funding_interval_hours": settings.FUNDING_INTERVAL_HOURS,
            "max_leverage": settings.MAX_LEVERAGE,
            "initial_capital": float(settings.INITIAL_CAPITAL),
        },
    }


# ---------------------------------------------------------------------- users
@router.get("/users")
def list_users(
    search: str = "",
    status: Optional[str] = None,
    limit: int = Query(10, ge=1, le=100),
    offset: int = Query(0, ge=0),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    limit, offset = _page(limit, offset)
    base = select(User).where(User.role == "user")
    if search.strip():
        q = f"%{search.strip()}%"
        base = base.where(or_(User.email.ilike(q), User.username.ilike(q), User.nickname.ilike(q)))
    if status:
        base = base.where(User.status == status)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    users = db.scalars(base.order_by(User.created_at.desc()).offset(offset).limit(limit)).all()
    out = []
    for u in users:
        ov = trading.get_overview(db, u)
        d = user_dict(u, admin=True)
        d["overview"] = {
            "total_asset": ov["total_asset"], "spot_value": ov["spot_value"], "futures_equity": ov["futures_equity"],
            "unrealized_pnl": ov["unrealized_pnl"], "realized_pnl": ov["realized_pnl"], "positions": len(ov["positions"]),
        }
        out.append(d)
    return {"users": out, "total": total, "limit": limit, "offset": offset}


@router.get("/users/{user_id}")
def user_detail(user_id: int, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    overview = trading.get_overview(db, user)
    balances = db.scalars(select(Balance).where(Balance.user_id == user.id)).all()
    positions = db.scalars(select(Position).where(Position.user_id == user.id).order_by(Position.opened_at.desc()).limit(100)).all()
    orders = db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc()).limit(30)).all()
    trades = db.scalars(select(Trade).where(Trade.user_id == user.id).order_by(Trade.created_at.desc()).limit(30)).all()
    ledger = db.scalars(select(LedgerEntry).where(LedgerEntry.user_id == user.id).order_by(LedgerEntry.created_at.desc()).limit(50)).all()
    resets = db.scalars(select(ResetLog).where(ResetLog.user_id == user.id).order_by(ResetLog.created_at.desc()).limit(20)).all()
    open_views = {p["id"]: p for p in overview["positions"]}
    pos_out = []
    for p in positions:
        d = position_dict(p)
        if p.id in open_views:
            d.update(open_views[p.id])
        pos_out.append(d)
    return {
        "user": user_dict(user, admin=True),
        "overview": overview,
        "balances": [{"id": b.id, "account_type": b.account_type, "currency": b.currency, "available": float(b.available), "frozen": float(b.frozen)} for b in balances],
        "positions": pos_out,
        "orders": [order_dict(o) for o in orders],
        "trades": [trade_dict(t) for t in trades],
        "ledger": [ledger_dict(e) for e in ledger],
        "reset_logs": [reset_log_dict(r) for r in resets],
        "api_key_count": len(db.scalars(select(ApiKey.id).where(ApiKey.user_id == user.id)).all()),
    }


class FreezeIn(BaseModel):
    frozen: bool
    reason: str = ""


@router.post("/users/{user_id}/freeze")
def freeze_user(user_id: int, payload: FreezeIn, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    if user.role == "admin":
        raise HTTPException(status_code=400, detail="不能冻结管理员账户")
    user.status = "frozen" if payload.frozen else "active"
    log_admin(db, admin, request, "freeze_user" if payload.frozen else "unfreeze_user", "user", user.id, {"reason": payload.reason, "username": user.username})
    db.commit()
    return {"message": "用户已冻结" if payload.frozen else "用户已解冻", "status": user.status}


class AdminResetIn(BaseModel):
    reason: str = "管理员重置用户账户"


@router.post("/users/{user_id}/reset")
def admin_reset_user(user_id: int, payload: AdminResetIn, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    if user.role == "admin":
        raise HTTPException(status_code=400, detail="不能重置管理员账户")
    try:
        db.scalars(select(User).where(User.id == user.id).with_for_update()).first()
        reset_user_account(db, user, f"admin:{admin.username}", payload.reason or "管理员重置用户账户", admin_id=admin.id)
        log_admin(db, admin, request, "reset_user_account", "user", user.id, {"reason": payload.reason, "username": user.username})
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"重置失败：{exc}")
    db.expire_all()
    fresh = db.get(User, user_id)
    return {"message": f"已将用户 {user.username} 的账户重置为初始状态", "overview": trading.get_overview(db, fresh)}


class UserLimitsIn(BaseModel):
    taker_fee: Optional[float] = None
    maker_fee: Optional[float] = None
    max_leverage: Optional[int] = None
    reset: bool = False


@router.patch("/users/{user_id}/limits")
def update_user_limits(user_id: int, payload: UserLimitsIn, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    ov = dict(user.fee_override or {})
    if payload.reset:
        ov = {}
    else:
        if payload.taker_fee is not None:
            if not (0 <= payload.taker_fee <= 0.01):
                raise HTTPException(status_code=400, detail="吃单费率需在 0 - 1% 之间")
            ov["taker"] = str(payload.taker_fee)
        if payload.maker_fee is not None:
            if not (0 <= payload.maker_fee <= 0.01):
                raise HTTPException(status_code=400, detail="挂单费率需在 0 - 1% 之间")
            ov["maker"] = str(payload.maker_fee)
        if payload.max_leverage is not None:
            if not (1 <= payload.max_leverage <= 20):
                raise HTTPException(status_code=400, detail="杠杆上限需在 1 - 20 之间")
            ov["max_leverage"] = payload.max_leverage
    user.fee_override = ov
    log_admin(db, admin, request, "update_user_limits", "user", user.id, {"username": user.username, "fee_override": ov})
    db.commit()
    return {"message": "用户费率/杠杆上限已更新", "fee_override": ov}


# --------------------------------------------------------------- orders/trades
@router.get("/orders")
def admin_orders(
    user_id: Optional[int] = None, symbol: Optional[str] = None, market_type: Optional[str] = None,
    status: Optional[str] = None, side: Optional[str] = None, start: Optional[str] = None, end: Optional[str] = None,
    limit: int = Query(20, ge=1, le=200), offset: int = Query(0, ge=0),
    admin: User = Depends(get_current_admin), db: Session = Depends(get_db),
):
    limit, offset = _page(limit, offset)
    base = select(Order)
    if user_id:
        base = base.where(Order.user_id == user_id)
    if symbol:
        base = base.where(Order.symbol == symbol.upper())
    if market_type:
        base = base.where(Order.market_type == market_type)
    if status:
        base = base.where(Order.status == status)
    if side:
        base = base.where(Order.side == side)
    s, e = _parse_dt(start), _parse_dt(end, end=True)
    if s:
        base = base.where(Order.created_at >= s)
    if e:
        base = base.where(Order.created_at <= e)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.scalars(base.order_by(Order.created_at.desc()).offset(offset).limit(limit)).all()
    uids = {o.user_id for o in rows}
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(uids))).all()} if uids else {}
    out = []
    for o in rows:
        d = order_dict(o)
        u = users.get(o.user_id)
        d["username"] = u.username if u else "-"
        d["email"] = u.email if u else "-"
        out.append(d)
    return {"orders": out, "total": total, "limit": limit, "offset": offset}


@router.post("/orders/{order_id}/cancel")
def admin_cancel_order(order_id: int, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="订单不存在")
    user = db.get(User, order.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    try:
        o = trading.cancel_order(db, user, order_id)
        log_admin(db, admin, request, "cancel_order", "order", order_id, {"order_no": o.order_no, "user_id": user.id})
        db.commit()
    except TradeError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    return {"message": "异常订单已撤销", "order": order_dict(o)}


@router.get("/trades")
def admin_trades(
    user_id: Optional[int] = None, symbol: Optional[str] = None, market_type: Optional[str] = None,
    start: Optional[str] = None, end: Optional[str] = None,
    limit: int = Query(20, ge=1, le=200), offset: int = Query(0, ge=0),
    admin: User = Depends(get_current_admin), db: Session = Depends(get_db),
):
    limit, offset = _page(limit, offset)
    base = select(Trade)
    if user_id:
        base = base.where(Trade.user_id == user_id)
    if symbol:
        base = base.where(Trade.symbol == symbol.upper())
    if market_type:
        base = base.where(Trade.market_type == market_type)
    s, e = _parse_dt(start), _parse_dt(end, end=True)
    if s:
        base = base.where(Trade.created_at >= s)
    if e:
        base = base.where(Trade.created_at <= e)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.scalars(base.order_by(Trade.created_at.desc()).offset(offset).limit(limit)).all()
    uids = {t.user_id for t in rows}
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(uids))).all()} if uids else {}
    out = []
    for t in rows:
        d = trade_dict(t)
        u = users.get(t.user_id)
        d["username"] = u.username if u else "-"
        out.append(d)
    return {"trades": out, "total": total, "limit": limit, "offset": offset}


# ----------------------------------------------------------- ledger & audit
@router.get("/ledger")
def admin_ledger(
    user_id: Optional[int] = None, account_type: Optional[str] = None, type: Optional[str] = None,
    currency: Optional[str] = None, start: Optional[str] = None, end: Optional[str] = None,
    limit: int = Query(20, ge=1, le=200), offset: int = Query(0, ge=0),
    admin: User = Depends(get_current_admin), db: Session = Depends(get_db),
):
    limit, offset = _page(limit, offset)
    base = select(LedgerEntry)
    if user_id:
        base = base.where(LedgerEntry.user_id == user_id)
    if account_type:
        base = base.where(LedgerEntry.account_type == account_type)
    if type:
        base = base.where(LedgerEntry.type == type)
    if currency:
        base = base.where(LedgerEntry.currency == currency.upper())
    s, e = _parse_dt(start), _parse_dt(end, end=True)
    if s:
        base = base.where(LedgerEntry.created_at >= s)
    if e:
        base = base.where(LedgerEntry.created_at <= e)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.scalars(base.order_by(LedgerEntry.created_at.desc(), LedgerEntry.id.desc()).offset(offset).limit(limit)).all()
    uids = {r.user_id for r in rows}
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(uids))).all()} if uids else {}
    out = []
    for r in rows:
        d = ledger_dict(r)
        u = users.get(r.user_id)
        d["username"] = u.username if u else "-"
        out.append(d)
    return {"ledger": out, "total": total, "limit": limit, "offset": offset}


@router.get("/liquidations")
def admin_liquidations(
    user_id: Optional[int] = None, limit: int = Query(20, ge=1, le=200), offset: int = Query(0, ge=0),
    admin: User = Depends(get_current_admin), db: Session = Depends(get_db),
):
    limit, offset = _page(limit, offset)
    base = select(LiquidationLog)
    if user_id:
        base = base.where(LiquidationLog.user_id == user_id)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.scalars(base.order_by(LiquidationLog.created_at.desc()).offset(offset).limit(limit)).all()
    uids = {r.user_id for r in rows}
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(uids))).all()} if uids else {}
    out = []
    for r in rows:
        d = liquidation_dict(r)
        d["username"] = users[r.user_id].username if r.user_id in users else "-"
        out.append(d)
    return {"liquidations": out, "total": total, "limit": limit, "offset": offset}


@router.get("/reset-logs")
def admin_reset_logs(
    user_id: Optional[int] = None, limit: int = Query(20, ge=1, le=200), offset: int = Query(0, ge=0),
    admin: User = Depends(get_current_admin), db: Session = Depends(get_db),
):
    limit, offset = _page(limit, offset)
    base = select(ResetLog)
    if user_id:
        base = base.where(ResetLog.user_id == user_id)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.scalars(base.order_by(ResetLog.created_at.desc()).offset(offset).limit(limit)).all()
    uids = {r.user_id for r in rows}
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(uids))).all()} if uids else {}
    out = []
    for r in rows:
        d = reset_log_dict(r)
        d["username"] = users[r.user_id].username if r.user_id in users else "-"
        out.append(d)
    return {"logs": out, "total": total, "limit": limit, "offset": offset}


@router.get("/export/{resource}")
def admin_export(resource: str, user_id: Optional[int] = None, start: Optional[str] = None, end: Optional[str] = None, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    if resource == "ledger":
        stmt = select(LedgerEntry)
        if user_id:
            stmt = stmt.where(LedgerEntry.user_id == user_id)
        s, e = _parse_dt(start), _parse_dt(end, end=True)
        if s:
            stmt = stmt.where(LedgerEntry.created_at >= s)
        if e:
            stmt = stmt.where(LedgerEntry.created_at <= e)
        rows = db.scalars(stmt.order_by(LedgerEntry.created_at.desc()).limit(10000)).all()
        users = {u.id: u for u in db.scalars(select(User)).all()}
        return _csv_response("ledger.csv", ["ID", "UserID", "Username", "Account", "Currency", "Type", "Amount", "BalanceAfter", "RefID", "Note", "Time"], [
            [r.id, r.user_id, users[r.user_id].username if r.user_id in users else "", r.account_type, r.currency, r.type, float(r.amount), float(r.balance_after), r.ref_id or "", r.note or "", r.created_at.isoformat() if r.created_at else ""] for r in rows
        ])
    if resource == "trades":
        stmt = select(Trade)
        if user_id:
            stmt = stmt.where(Trade.user_id == user_id)
        rows = db.scalars(stmt.order_by(Trade.created_at.desc()).limit(10000)).all()
        return _csv_response("trades.csv", ["ID", "TradeNo", "UserID", "Symbol", "Market", "Side", "Price", "Qty", "QuoteQty", "Fee", "RealizedPnl", "Role", "Time"], [
            [t.id, t.trade_no, t.user_id, t.symbol, t.market_type, t.side, float(t.price), float(t.qty), float(t.quote_qty), float(t.fee), float(t.realized_pnl), t.role, t.created_at.isoformat() if t.created_at else ""] for t in rows
        ])
    if resource == "orders":
        stmt = select(Order)
        if user_id:
            stmt = stmt.where(Order.user_id == user_id)
        rows = db.scalars(stmt.order_by(Order.created_at.desc()).limit(10000)).all()
        return _csv_response("orders.csv", ["ID", "OrderNo", "UserID", "Symbol", "Market", "Side", "Type", "Price", "Qty", "FilledQty", "AvgPrice", "Status", "Fee", "RealizedPnl", "Leverage", "Time"], [
            [o.id, o.order_no, o.user_id, o.symbol, o.market_type, o.side, o.order_type, float(o.price) if o.price is not None else "", float(o.qty), float(o.filled_qty), float(o.avg_price) if o.avg_price is not None else "", o.status, float(o.fee), float(o.realized_pnl), o.leverage, o.created_at.isoformat() if o.created_at else ""] for o in rows
        ])
    if resource == "liquidations":
        rows = db.scalars(select(LiquidationLog).order_by(LiquidationLog.created_at.desc()).limit(10000)).all()
        return _csv_response("liquidations.csv", ["ID", "UserID", "PositionID", "Symbol", "Market", "Side", "Qty", "Price", "Margin", "Loss", "Reason", "Time"], [
            [l.id, l.user_id, l.position_id, l.symbol, l.market_type, l.side, float(l.qty), float(l.price), float(l.margin), float(l.loss), l.reason, l.created_at.isoformat() if l.created_at else ""] for l in rows
        ])
    if resource == "resets":
        rows = db.scalars(select(ResetLog).order_by(ResetLog.created_at.desc()).limit(5000)).all()
        return _csv_response("reset_logs.csv", ["ID", "UserID", "Operator", "Reason", "Time"], [
            [r.id, r.user_id, r.operator, r.reason, r.created_at.isoformat() if r.created_at else ""] for r in rows
        ])
    if resource == "users":
        rows = db.scalars(select(User).where(User.role == "user").order_by(User.created_at.desc())).all()
        return _csv_response("users.csv", ["ID", "Username", "Email", "Nickname", "Status", "CreatedAt", "LastLoginAt"], [
            [u.id, u.username, u.email, u.nickname, u.status, u.created_at.isoformat() if u.created_at else "", u.last_login_at.isoformat() if u.last_login_at else ""] for u in rows
        ])
    raise HTTPException(status_code=400, detail="不支持的导出类型")


# ------------------------------------------------------ pairs & currencies
class PairIn(BaseModel):
    symbol: str = Field(min_length=5, max_length=32)
    base: str = Field(min_length=2, max_length=12)
    quote: str = Field(default="USDT", max_length=12)
    kind: str = "main"
    price_precision: int = Field(default=2, ge=0, le=10)
    qty_precision: int = Field(default=4, ge=0, le=8)
    min_qty: float = 0.0001
    min_notional: float = 1
    taker_fee: float = 0.001
    maker_fee: float = 0.0008
    max_leverage: int = Field(default=10, ge=1, le=20)
    spot_enabled: bool = True
    leverage_enabled: bool = True
    futures_enabled: bool = True
    enabled: bool = True
    seed_price: float = 1
    sort_order: int = 100


class PairUpdate(BaseModel):
    kind: Optional[str] = None
    price_precision: Optional[int] = Field(default=None, ge=0, le=10)
    qty_precision: Optional[int] = Field(default=None, ge=0, le=8)
    min_qty: Optional[float] = None
    min_notional: Optional[float] = None
    taker_fee: Optional[float] = None
    maker_fee: Optional[float] = None
    max_leverage: Optional[int] = Field(default=None, ge=1, le=20)
    spot_enabled: Optional[bool] = None
    leverage_enabled: Optional[bool] = None
    futures_enabled: Optional[bool] = None
    enabled: Optional[bool] = None
    seed_price: Optional[float] = None
    sort_order: Optional[int] = None


@router.get("/pairs")
def admin_pairs(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    rows = db.scalars(select(TradingPair).order_by(TradingPair.sort_order)).all()
    return {"pairs": [pair_dict(p) for p in rows]}


@router.post("/pairs")
def create_pair(payload: PairIn, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    symbol = payload.symbol.upper().strip()
    base, quote = payload.base.upper().strip(), payload.quote.upper().strip()
    if symbol != f"{base}-{quote}":
        raise HTTPException(status_code=400, detail="交易对格式需为 BASE-QUOTE，且与 base/quote 一致")
    if db.get(TradingPair, symbol):
        raise HTTPException(status_code=409, detail="交易对已存在")
    for c in (base, quote):
        if not db.get(Currency, c):
            raise HTTPException(status_code=400, detail=f"币种 {c} 不存在，请先添加币种")
    pair = TradingPair(
        symbol=symbol, base=base, quote=quote, kind=payload.kind, price_precision=payload.price_precision,
        qty_precision=payload.qty_precision, min_qty=Decimal(str(payload.min_qty)), min_notional=Decimal(str(payload.min_notional)),
        taker_fee=Decimal(str(payload.taker_fee)), maker_fee=Decimal(str(payload.maker_fee)), max_leverage=payload.max_leverage,
        spot_enabled=payload.spot_enabled, leverage_enabled=payload.leverage_enabled, futures_enabled=payload.futures_enabled,
        enabled=payload.enabled, seed_price=Decimal(str(payload.seed_price)), sort_order=payload.sort_order,
    )
    db.add(pair)
    log_admin(db, admin, request, "create_pair", "pair", symbol, payload.model_dump())
    db.commit()
    market.configure()
    return {"message": f"交易对 {symbol} 已创建", "pair": pair_dict(pair)}


@router.patch("/pairs/{symbol}")
def update_pair(symbol: str, payload: PairUpdate, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    pair = db.get(TradingPair, symbol.upper())
    if not pair:
        raise HTTPException(status_code=404, detail="交易对不存在")
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        if v is None:
            continue
        if k in ("min_qty", "min_notional", "taker_fee", "maker_fee", "seed_price"):
            setattr(pair, k, Decimal(str(v)))
        else:
            setattr(pair, k, v)
    log_admin(db, admin, request, "update_pair", "pair", pair.symbol, data)
    db.commit()
    db.refresh(pair)
    market.configure()
    return {"message": f"交易对 {pair.symbol} 已更新", "pair": pair_dict(pair)}


class CurrencyIn(BaseModel):
    code: str = Field(min_length=2, max_length=10)
    name: str = Field(min_length=1, max_length=40)
    kind: str = "main"
    color: str = "#fcd535"
    precision: int = Field(default=6, ge=0, le=12)
    sort_order: int = 100
    enabled: bool = True


class CurrencyUpdate(BaseModel):
    name: Optional[str] = None
    kind: Optional[str] = None
    color: Optional[str] = None
    precision: Optional[int] = Field(default=None, ge=0, le=12)
    sort_order: Optional[int] = None
    enabled: Optional[bool] = None


@router.get("/currencies")
def admin_currencies(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    return {"currencies": [currency_dict(c) for c in db.scalars(select(Currency).order_by(Currency.sort_order)).all()]}


@router.post("/currencies")
def create_currency(payload: CurrencyIn, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    code = payload.code.upper().strip()
    if db.get(Currency, code):
        raise HTTPException(status_code=409, detail="币种已存在")
    c = Currency(code=code, name=payload.name, kind=payload.kind, color=payload.color, precision=payload.precision, sort_order=payload.sort_order, enabled=payload.enabled)
    db.add(c)
    log_admin(db, admin, request, "create_currency", "currency", code, payload.model_dump())
    db.commit()
    return {"message": f"币种 {code} 已添加", "currency": currency_dict(c)}


@router.patch("/currencies/{code}")
def update_currency(code: str, payload: CurrencyUpdate, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    c = db.get(Currency, code.upper())
    if not c:
        raise HTTPException(status_code=404, detail="币种不存在")
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        if v is not None:
            setattr(c, k, v)
    log_admin(db, admin, request, "update_currency", "currency", c.code, data)
    db.commit()
    return {"message": f"币种 {c.code} 已更新", "currency": currency_dict(c)}


# ------------------------------------------------------------------- configs
@router.get("/config")
def get_config(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    rows = db.scalars(select(SystemConfig).order_by(SystemConfig.key)).all()
    return {"configs": [{"key": c.key, "value": c.value, "description": c.description, "updated_at": c.updated_at.isoformat() if c.updated_at else None} for c in rows]}


class ConfigIn(BaseModel):
    values: dict[str, Any]


@router.put("/config")
def update_config(payload: ConfigIn, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    changed: dict[str, Any] = {}
    fee_changed = False
    for key, raw in payload.values.items():
        if key not in CONFIG_KEYS:
            raise HTTPException(status_code=400, detail=f"未知配置项：{key}")
        try:
            if key in INT_KEYS:
                val: Any = int(raw)
            elif key in DECIMAL_KEYS:
                val = str(Decimal(str(raw)))
            elif key == "allow_virtual_deposit":
                val = bool(raw) if isinstance(raw, bool) else str(raw).lower() in ("1", "true", "yes", "on")
            else:
                val = str(raw)
        except Exception:
            raise HTTPException(status_code=400, detail=f"配置项 {key} 的值格式不正确")
        if key in ("taker_fee", "maker_fee"):
            if not (Decimal("0") <= Decimal(val) <= Decimal("0.01")):
                raise HTTPException(status_code=400, detail="手续费率需在 0 - 1% 之间")
            fee_changed = True
        if key == "max_leverage" and not (1 <= val <= 20):
            raise HTTPException(status_code=400, detail="最大杠杆需在 1 - 20 之间")
        if key == "max_leverage_spot" and not (1 <= val <= 10):
            raise HTTPException(status_code=400, detail="杠杆最大倍数需在 1 - 10 之间")
        if key == "funding_interval_hours" and val not in (1, 2, 4, 6, 8, 12, 24):
            raise HTTPException(status_code=400, detail="资金费周期仅支持 1/2/4/6/8/12/24 小时")
        if key == "initial_capital" and not (Decimal("100") <= Decimal(val) <= Decimal("100000000")):
            raise HTTPException(status_code=400, detail="初始本金需在 100 - 100,000,000 之间")
        if key == "market_source" and val not in ("okx", "binance"):
            raise HTTPException(status_code=400, detail="行情数据源仅支持 okx / binance")
        row = db.get(SystemConfig, key)
        if row:
            row.value = val
        else:
            db.add(SystemConfig(key=key, value=val, description=""))
        changed[key] = val
    db.flush()
    apply_runtime_config(db, sync_pair_fees=fee_changed)
    log_admin(db, admin, request, "update_config", "config", None, changed)
    db.commit()
    return {"message": "系统配置已热更新", "changed": changed}


@router.get("/logs")
def admin_logs(
    action: Optional[str] = None, admin_id: Optional[int] = None,
    limit: int = Query(20, ge=1, le=200), offset: int = Query(0, ge=0),
    admin: User = Depends(get_current_admin), db: Session = Depends(get_db),
):
    limit, offset = _page(limit, offset)
    base = select(AdminLog)
    if action:
        base = base.where(AdminLog.action == action)
    if admin_id:
        base = base.where(AdminLog.admin_id == admin_id)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.scalars(base.order_by(AdminLog.created_at.desc()).offset(offset).limit(limit)).all()
    return {"logs": [admin_log_dict(l) for l in rows], "total": total, "limit": limit, "offset": offset}


@router.post("/funding/settle")
def manual_funding_settle(request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    try:
        count = trading.settle_funding(db, force=True)
        log_admin(db, admin, request, "settle_funding", "funding", None, {"positions": count})
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"资金费结算失败：{exc}")
    return {"message": f"已对 {count} 个永续持仓完成资金费结算", "settled": count}


@router.post("/risk/check")
def manual_risk_check(request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    try:
        count = trading.risk_check_all(db)
        log_admin(db, admin, request, "risk_check", "risk", None, {"actions": count})
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"风控检查失败：{exc}")
    return {"message": f"风控检查完成，触发 {count} 次止盈止损/强平", "actions": count}
