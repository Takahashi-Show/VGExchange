"""Account operations: transfers, virtual deposits, account reset and watchlist."""
from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import get_current_user, require_trader
from ..models import (
    Balance,
    LedgerEntry,
    Order,
    Position,
    ResetLog,
    Trade,
    TradingPair,
    User,
    Watchlist,
)
from ..schemas import DepositIn, ResetIn, TransferIn
from ..services import trading
from ..services.trading import TradeError, m
from ..serializers import reset_log_dict


def _fmt_amount(amount: Decimal) -> str:
    text = format(amount, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"

router = APIRouter(prefix="/api/v1/account", tags=["account"])

ACCOUNTS = {"spot", "futures", "funding"}


@router.post("/transfer")
def transfer(payload: TransferIn, user: User = Depends(require_trader), db: Session = Depends(get_db)):
    src, dst = payload.from_account.lower(), payload.to_account.lower()
    if src not in ACCOUNTS or dst not in ACCOUNTS:
        raise HTTPException(status_code=400, detail="无效的账户类型")
    if src == dst:
        raise HTTPException(status_code=400, detail="转出与转入账户不能相同")
    currency = payload.currency.upper()
    amount = m(payload.amount)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="划转金额必须大于 0")
    if not db.get(TradingPair, f"{currency}-USDT") and currency != "USDT":
        # allow transferring any currency that exists in balances; still sanity check length
        if len(currency) > 10:
            raise HTTPException(status_code=400, detail="无效的币种")
    try:
        # lock in deterministic order to avoid deadlocks between opposite transfers
        first, second = sorted([(src, dst), (dst, src)])
        # Touch balances in sorted order; adjust_available locks each row.
        trading.get_or_create_balance(db, user.id, first[0], currency, lock=True)
        trading.get_or_create_balance(db, user.id, first[1], currency, lock=True)
        trading.adjust_available(db, user.id, src, currency, -amount, "transfer_out", f"从{src}划转至{dst}", f"transfer:{src}:{dst}")
        trading.adjust_available(db, user.id, dst, currency, amount, "transfer_in", f"从{src}划转至{dst}", f"transfer:{src}:{dst}")
        db.commit()
    except TradeError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    return {"message": f"已成功划转 {_fmt_amount(amount)} {currency}"}


@router.post("/deposit")
def virtual_deposit(payload: DepositIn, user: User = Depends(require_trader), db: Session = Depends(get_db)):
    if not settings.ALLOW_VIRTUAL_DEPOSIT:
        raise HTTPException(status_code=403, detail="模拟充值功能已关闭")
    currency = payload.currency.upper()
    amount = m(payload.amount)
    if amount <= 0 or amount > Decimal("10000000"):
        raise HTTPException(status_code=400, detail="单次模拟充值金额需在 0 - 10,000,000 之间")
    if not db.get(TradingPair, f"{currency}-USDT") and currency != "USDT":
        raise HTTPException(status_code=400, detail="不支持该币种的模拟充值")
    try:
        bal = trading.adjust_available(db, user.id, "spot", currency, amount, "deposit", f"模拟充值 {currency} ({payload.network or 'VIRTUAL'})")
        db.commit()
        db.refresh(bal)
    except TradeError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    return {"message": f"模拟充值成功：{_fmt_amount(amount)} {currency}", "balance": float(bal.available)}


def reset_user_account(db: Session, user: User, operator: str, reason: str, admin_id: int | None = None) -> dict:
    """Archive current account state and restore the initial virtual capital."""
    balances = db.scalars(select(Balance).where(Balance.user_id == user.id).with_for_update()).all()
    positions = db.scalars(select(Position).where(Position.user_id == user.id, Position.status == "open")).all()
    snapshot = {
        "balances": [
            {"account_type": b.account_type, "currency": b.currency, "available": float(b.available), "frozen": float(b.frozen)}
            for b in balances
        ],
        "open_positions": [
            {"symbol": p.symbol, "market_type": p.market_type, "side": p.side, "qty": float(p.qty), "entry_price": float(p.entry_price), "margin": float(p.margin)}
            for p in positions
        ],
        "orders_count": len(db.scalars(select(Order.id).where(Order.user_id == user.id)).all()),
        "trades_count": len(db.scalars(select(Trade.id).where(Trade.user_id == user.id)).all()),
        "ledger_count": len(db.scalars(select(LedgerEntry.id).where(LedgerEntry.user_id == user.id)).all()),
        "reset_at": trading.now_utc().isoformat(),
    }
    db.execute(delete(Trade).where(Trade.user_id == user.id))
    db.execute(delete(Order).where(Order.user_id == user.id))
    db.execute(delete(Position).where(Position.user_id == user.id))
    db.execute(delete(LedgerEntry).where(LedgerEntry.user_id == user.id))
    db.execute(delete(Balance).where(Balance.user_id == user.id))
    db.flush()
    db.expire_all()
    capital = Decimal(str(settings.INITIAL_CAPITAL))
    bal = Balance(user_id=user.id, account_type="spot", currency="USDT", available=capital, frozen=Decimal("0"))
    db.add(bal)
    db.flush()
    db.add(LedgerEntry(
        user_id=user.id, account_type="spot", currency="USDT", type="reset_bonus",
        amount=capital, balance_after=capital, note=f"账户重置，恢复初始虚拟本金（操作人：{operator}）",
    ))
    log = ResetLog(user_id=user.id, admin_id=admin_id, operator=operator, reason=reason, snapshot=snapshot)
    db.add(log)
    db.flush()
    return {"log_id": log.id, "capital": float(capital)}


@router.post("/reset")
def reset_my_account(payload: ResetIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.confirm.strip().upper() not in ("RESET", "确认重置", "CONFIRM"):
        raise HTTPException(status_code=400, detail="请输入 RESET 以确认重置账户")
    try:
        # lock user row to serialise concurrent reset requests
        db.scalars(select(User).where(User.id == user.id).with_for_update()).first()
        reset_user_account(db, user, "self", payload.reason or "用户自助一键重置账户")
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"重置失败：{exc}")
    db.expire_all()
    fresh = db.get(User, user.id)
    return {"message": "账户已重置为 10 万 USDT 初始状态", "overview": trading.get_overview(db, fresh)}


@router.get("/reset-logs")
def my_reset_logs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(ResetLog).where(ResetLog.user_id == user.id).order_by(ResetLog.created_at.desc()).limit(20)).all()
    return {"logs": [reset_log_dict(r) for r in rows]}


@router.get("/watchlist")
def get_watchlist(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Watchlist).where(Watchlist.user_id == user.id).order_by(Watchlist.created_at)).all()
    return {"symbols": [w.symbol for w in rows]}


class WatchIn(BaseModel):
    symbol: str = Field(min_length=3, max_length=32)


@router.post("/watchlist")
def add_watch(payload: WatchIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    symbol = payload.symbol.upper()
    if not db.get(TradingPair, symbol):
        raise HTTPException(status_code=404, detail="交易对不存在")
    exists = db.scalars(select(Watchlist).where(Watchlist.user_id == user.id, Watchlist.symbol == symbol)).first()
    if not exists:
        db.add(Watchlist(user_id=user.id, symbol=symbol))
        db.commit()
    return {"ok": True, "symbol": symbol}


@router.delete("/watchlist/{symbol}")
def remove_watch(symbol: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.scalars(select(Watchlist).where(Watchlist.user_id == user.id, Watchlist.symbol == symbol.upper())).first()
    if row:
        db.delete(row)
        db.commit()
    return {"ok": True}
