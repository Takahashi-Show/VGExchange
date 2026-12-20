"""Trading endpoints: orders, trades, positions, margin, overview and ledger."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, rate_limit, require_trader
from ..models import LedgerEntry, Order, Position, Trade, User
from ..schemas import ClosePositionIn, MarginAddIn, OrderIn, TpSlIn
from ..serializers import ledger_dict, order_dict, position_dict, trade_dict
from ..services import trading
from ..services.trading import TradeError

router = APIRouter(prefix="/api/v1/trade", tags=["trade"])


def _order_rate_limit(request: Request) -> None:
    rate_limit(request, "orders", 120)


class CancelAllIn(BaseModel):
    symbol: Optional[str] = None
    market_type: Optional[str] = None


@router.post("/orders")
def create_order(payload: OrderIn, user: User = Depends(require_trader), db: Session = Depends(get_db), _: None = Depends(_order_rate_limit)):
    if payload.qty is None or payload.qty <= 0:
        raise HTTPException(status_code=400, detail="请输入有效的下单数量")
    try:
        if payload.market_type == "spot":
            order = trading.place_spot_order(db, user, payload.symbol, payload.side, payload.order_type, payload.qty, payload.price)
        elif payload.market_type == "leverage":
            order = trading.place_leverage_order(
                db, user, payload.symbol, payload.side, payload.order_type, payload.qty, payload.price,
                payload.leverage, payload.margin_mode, payload.tp_price, payload.sl_price,
            )
        elif payload.market_type == "futures":
            order = trading.place_futures_order(
                db, user, payload.symbol, payload.side, payload.order_type, payload.qty, payload.price,
                payload.leverage, payload.margin_mode, payload.reduce_only, payload.tp_price, payload.sl_price,
            )
        else:
            raise TradeError("不支持的交易类型")
        db.commit()
        db.refresh(order)
    except TradeError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"下单失败：{exc}")
    messages = {
        "filled": "订单已成交",
        "open": "委托已提交，等待成交",
        "partial": "订单部分成交",
        "canceled": order.reject_reason or "订单已撤销",
    }
    return {"order": order_dict(order), "message": messages.get(order.status, "订单已提交")}


@router.get("/orders")
def list_orders(
    scope: str = Query("open", pattern="^(open|history|all)$"),
    market_type: Optional[str] = None,
    symbol: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = Query(100, ge=1, le=300),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    base = select(Order).where(Order.user_id == user.id)
    if scope == "open":
        base = base.where(Order.status.in_(["open", "partial"]))
    elif scope == "history":
        base = base.where(Order.status.notin_(["open", "partial"]))
    if market_type:
        base = base.where(Order.market_type == market_type)
    if symbol:
        base = base.where(Order.symbol == symbol.upper())
    if status:
        base = base.where(Order.status == status)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.scalars(base.order_by(Order.created_at.desc()).offset(offset).limit(limit)).all()
    return {"orders": [order_dict(o) for o in rows], "total": total}


@router.post("/orders/cancel-all")
def cancel_all(payload: CancelAllIn, user: User = Depends(require_trader), db: Session = Depends(get_db)):
    try:
        count = trading.cancel_all_orders(db, user, payload.symbol, payload.market_type)
        db.commit()
    except TradeError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    return {"canceled": count, "message": f"已撤销 {count} 笔委托"}


@router.post("/orders/{order_id}/cancel")
def cancel(order_id: int, user: User = Depends(require_trader), db: Session = Depends(get_db)):
    try:
        order = trading.cancel_order(db, user, order_id)
        db.commit()
        db.refresh(order)
    except TradeError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    return {"order": order_dict(order), "message": "撤单成功"}


@router.get("/trades")
def list_trades(
    symbol: Optional[str] = None,
    market_type: Optional[str] = None,
    limit: int = Query(100, ge=1, le=300),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    base = select(Trade).where(Trade.user_id == user.id)
    if symbol:
        base = base.where(Trade.symbol == symbol.upper())
    if market_type:
        base = base.where(Trade.market_type == market_type)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.scalars(base.order_by(Trade.created_at.desc()).offset(offset).limit(limit)).all()
    return {"trades": [trade_dict(t) for t in rows], "total": total}


@router.get("/positions")
def list_positions(
    status: str = Query("open", pattern="^(open|closed|all)$"),
    market_type: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if status == "open":
        overview = trading.get_overview(db, user)
        positions = overview["positions"]
        if market_type:
            positions = [p for p in positions if p["market_type"] == market_type]
        return {"positions": positions}
    stmt = select(Position).where(Position.user_id == user.id)
    if status == "closed":
        stmt = stmt.where(Position.status != "open")
    if market_type:
        stmt = stmt.where(Position.market_type == market_type)
    rows = db.scalars(stmt.order_by(Position.opened_at.desc()).limit(200)).all()
    out = []
    for p in rows:
        d = position_dict(p)
        d.update({
            "unrealized_pnl": 0.0, "unrealized_pnl_pct": 0.0, "notional": float((p.mark_price or p.entry_price) * p.qty),
            "margin_ratio": 0.0, "effective_margin": float(p.margin),
        })
        out.append(d)
    return {"positions": out}


@router.post("/positions/{position_id}/close")
def close_position(position_id: int, payload: ClosePositionIn, user: User = Depends(require_trader), db: Session = Depends(get_db)):
    try:
        res = trading.close_position(db, user, position_id, payload.qty)
        db.commit()
        db.refresh(res["position"])
        db.refresh(res["order"])
    except TradeError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    return {
        "position": position_dict(res["position"]),
        "order": order_dict(res["order"]),
        "realized_pnl": float(res["realized_pnl"]),
        "message": "平仓成功" if res["position"].status != "open" else "已部分平仓",
    }


@router.post("/positions/{position_id}/margin")
def add_margin(position_id: int, payload: MarginAddIn, user: User = Depends(require_trader), db: Session = Depends(get_db)):
    try:
        pos = trading.add_position_margin(db, user, position_id, payload.amount)
        db.commit()
        db.refresh(pos)
    except TradeError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    return {"message": "追加保证金成功", "position": position_dict(pos)}


@router.put("/positions/{position_id}/tpsl")
def set_tpsl(position_id: int, payload: TpSlIn, user: User = Depends(require_trader), db: Session = Depends(get_db)):
    try:
        pos = trading.update_position_tpsl(db, user, position_id, payload.tp_price, payload.sl_price)
        db.commit()
        db.refresh(pos)
    except TradeError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    return {"message": "止盈止损已更新", "position": position_dict(pos)}


@router.get("/overview")
def overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return trading.get_overview(db, user)


@router.get("/ledger")
def ledger(
    account_type: Optional[str] = None,
    type: Optional[str] = None,
    currency: Optional[str] = None,
    limit: int = Query(100, ge=1, le=300),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    base = select(LedgerEntry).where(LedgerEntry.user_id == user.id)
    if account_type:
        base = base.where(LedgerEntry.account_type == account_type)
    if type:
        base = base.where(LedgerEntry.type == type)
    if currency:
        base = base.where(LedgerEntry.currency == currency.upper())
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.scalars(base.order_by(LedgerEntry.created_at.desc(), LedgerEntry.id.desc()).offset(offset).limit(limit)).all()
    return {"ledger": [ledger_dict(e) for e in rows], "total": total}


@router.get("/orders/{order_id}")
def get_order(order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = db.scalars(select(Order).where(Order.id == order_id, Order.user_id == user.id)).first()
    if not order:
        raise HTTPException(status_code=404, detail="订单不存在")
    return {"order": order_dict(order)}
