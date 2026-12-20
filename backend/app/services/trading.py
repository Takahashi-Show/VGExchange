"""Virtual trading engine: spot, spot-margin (leverage) and perpetual futures.

All accounting is done with Decimal and persisted inside database transactions.
Balance rows and orders are locked with SELECT ... FOR UPDATE (plus advisory
transaction locks for per-user/position keys) to keep concurrent operations safe.
No real funds or real orders are ever involved.
"""
from __future__ import annotations

import logging
import random
import string
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_DOWN, ROUND_HALF_UP
from typing import Any, Optional

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from ..config import settings
from ..models import (
    Balance,
    LedgerEntry,
    LiquidationLog,
    Order,
    Position,
    Trade,
    TradingPair,
    User,
)
from .market import market

logger = logging.getLogger("virtualgold.trading")

D0 = Decimal("0")
D1 = Decimal("1")
D8 = Decimal("0.00000001")
D12 = Decimal("0.000000000001")
ZERO = Decimal("0")
USDT = "USDT"


class TradeError(Exception):
    """Business rule violation that should be shown to the user."""


def dec(value: Any) -> Decimal:
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value))
    except Exception:
        raise TradeError("无效的数值")


def m(value: Any) -> Decimal:
    """Money / quote-currency amount rounded to 8 decimals."""
    return dec(value).quantize(D8, rounding=ROUND_HALF_UP)


def p12(value: Any) -> Decimal:
    return dec(value).quantize(D12, rounding=ROUND_HALF_UP)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _advisory_lock(db: Session, key: str) -> None:
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": key[:120]})


def _rand(n: int) -> str:
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=n))


def new_order_no() -> str:
    return f"VG{now_utc().strftime('%y%m%d%H%M%S')}{_rand(6)}"


def new_trade_no() -> str:
    return f"T{now_utc().strftime('%y%m%d%H%M%S')}{uuid.uuid4().hex[:8].upper()}"


# --------------------------------------------------------------------- helpers
def get_pair(db: Session, symbol: str) -> TradingPair:
    pair = db.get(TradingPair, symbol.upper())
    if not pair or not pair.enabled:
        raise TradeError("交易对不存在或已停用")
    return pair


def q_price(pair: TradingPair, value: Any) -> Decimal:
    v = dec(value)
    q = Decimal(1).scaleb(-int(pair.price_precision))
    return v.quantize(q, rounding=ROUND_DOWN)


def q_qty(pair: TradingPair, value: Any) -> Decimal:
    v = dec(value)
    q = Decimal(1).scaleb(-int(pair.qty_precision))
    return v.quantize(q, rounding=ROUND_DOWN)


def validate_qty(pair: TradingPair, qty: Any, price: Decimal) -> Decimal:
    q = q_qty(pair, qty)
    if q <= 0:
        raise TradeError("数量必须大于 0")
    if q < dec(pair.min_qty):
        raise TradeError(f"最小下单数量为 {pair.min_qty} {pair.base}")
    notional = q * price
    if notional < dec(pair.min_notional):
        raise TradeError(f"最小下单金额为 {pair.min_notional} {pair.quote}")
    if notional > settings.MAX_ORDER_NOTIONAL:
        raise TradeError(f"单笔订单名义价值不能超过 {settings.MAX_ORDER_NOTIONAL} USDT")
    if q > settings.MAX_ORDER_QTY:
        raise TradeError("单笔下单数量超出风控限制")
    return q


def fee_rates(user: User, pair: TradingPair, market_type: str) -> tuple[Decimal, Decimal]:
    """Returns (maker_fee, taker_fee)."""
    if market_type == "futures":
        maker, taker = settings.FUTURES_MAKER_FEE, settings.FUTURES_TAKER_FEE
    else:
        maker, taker = dec(pair.maker_fee), dec(pair.taker_fee)
    ov = user.fee_override or {}
    if ov.get("maker") is not None:
        maker = dec(ov["maker"])
    if ov.get("taker") is not None:
        taker = dec(ov["taker"])
    return maker, taker


def max_leverage_for(user: User, pair: TradingPair, market_type: str) -> int:
    cap = settings.MAX_LEVERAGE if market_type == "futures" else settings.MAX_LEVERAGE_SPOT
    cap = min(cap, int(pair.max_leverage))
    ov = user.fee_override or {}
    if ov.get("max_leverage") is not None:
        try:
            cap = min(cap, int(ov["max_leverage"]))
        except (TypeError, ValueError):
            pass
    return max(1, cap)


def validate_leverage(user: User, pair: TradingPair, market_type: str, leverage: Any) -> int:
    try:
        lev = int(leverage)
    except (TypeError, ValueError):
        raise TradeError("无效的杠杆倍数")
    if lev < 1 or lev > max_leverage_for(user, pair, market_type):
        raise TradeError(f"杠杆倍数需在 1x - {max_leverage_for(user, pair, market_type)}x 之间")
    return lev


def validate_margin_mode(mode: str) -> str:
    mode = (mode or "isolated").lower()
    if mode not in ("isolated", "cross"):
        raise TradeError("无效的保证金模式")
    return mode


def get_balance(db: Session, user_id: int, account_type: str, currency: str, lock: bool = False) -> Optional[Balance]:
    stmt = select(Balance).where(
        Balance.user_id == user_id, Balance.account_type == account_type, Balance.currency == currency
    )
    if lock:
        _advisory_lock(db, f"bal:{user_id}:{account_type}:{currency}")
        stmt = stmt.with_for_update()
    return db.scalars(stmt).first()


def get_or_create_balance(db: Session, user_id: int, account_type: str, currency: str, lock: bool = False) -> Balance:
    bal = get_balance(db, user_id, account_type, currency, lock=lock)
    if bal is None:
        bal = Balance(user_id=user_id, account_type=account_type, currency=currency, available=ZERO, frozen=ZERO)
        db.add(bal)
        db.flush()
    return bal


def add_ledger(
    db: Session,
    user_id: int,
    account_type: str,
    currency: str,
    entry_type: str,
    amount: Decimal,
    balance_after: Decimal,
    note: str = "",
    ref_id: Optional[str] = None,
) -> LedgerEntry:
    entry = LedgerEntry(
        user_id=user_id,
        account_type=account_type,
        currency=currency,
        type=entry_type,
        amount=amount,
        balance_after=balance_after,
        note=note[:255],
        ref_id=ref_id,
    )
    db.add(entry)
    return entry


def adjust_available(
    db: Session,
    user_id: int,
    account_type: str,
    currency: str,
    delta: Decimal,
    entry_type: str,
    note: str = "",
    ref_id: Optional[str] = None,
    allow_negative: bool = False,
) -> Balance:
    bal = get_or_create_balance(db, user_id, account_type, currency, lock=True)
    new_available = dec(bal.available) + dec(delta)
    if new_available < 0 and not allow_negative:
        raise TradeError(f"{currency} 可用余额不足")
    bal.available = new_available
    bal.updated_at = now_utc()
    add_ledger(db, user_id, account_type, currency, entry_type, dec(delta), new_available, note, ref_id)
    return bal


def freeze_funds(db: Session, user_id: int, account_type: str, currency: str, amount: Decimal) -> Balance:
    bal = get_or_create_balance(db, user_id, account_type, currency, lock=True)
    amount = dec(amount)
    if dec(bal.available) < amount:
        raise TradeError(f"{currency} 可用余额不足")
    bal.available = dec(bal.available) - amount
    bal.frozen = dec(bal.frozen) + amount
    bal.updated_at = now_utc()
    return bal


def unfreeze_funds(db: Session, user_id: int, account_type: str, currency: str, amount: Decimal) -> Balance:
    bal = get_or_create_balance(db, user_id, account_type, currency, lock=True)
    amount = dec(amount)
    if amount <= 0:
        return bal
    if dec(bal.frozen) + D8 < amount:
        amount = dec(bal.frozen)
    bal.frozen = max(ZERO, dec(bal.frozen) - amount)
    bal.available = dec(bal.available) + amount
    bal.updated_at = now_utc()
    return bal


def _get_open_position(db: Session, user_id: int, symbol: str, market_type: str, lock: bool = True) -> Optional[Position]:
    if lock:
        _advisory_lock(db, f"pos:{user_id}:{symbol}:{market_type}")
    stmt = select(Position).where(
        Position.user_id == user_id,
        Position.symbol == symbol,
        Position.market_type == market_type,
        Position.status == "open",
    )
    if lock:
        stmt = stmt.with_for_update()
    return db.scalars(stmt.order_by(Position.id.desc())).first()


def _create_order(
    db: Session,
    user: User,
    pair: TradingPair,
    market_type: str,
    side: str,
    order_type: str,
    qty: Decimal,
    price: Optional[Decimal],
    leverage: int = 1,
    margin_mode: str = "isolated",
    reduce_only: bool = False,
    tp_price: Optional[Decimal] = None,
    sl_price: Optional[Decimal] = None,
    frozen_amount: Decimal = ZERO,
    frozen_currency: Optional[str] = None,
) -> Order:
    order = Order(
        order_no=new_order_no(),
        user_id=user.id,
        symbol=pair.symbol,
        market_type=market_type,
        side=side,
        order_type=order_type,
        price=price,
        qty=qty,
        filled_qty=ZERO,
        status="open",
        leverage=leverage,
        margin_mode=margin_mode,
        reduce_only=reduce_only,
        tp_price=tp_price,
        sl_price=sl_price,
        frozen_amount=frozen_amount,
        frozen_currency=frozen_currency,
        fee_currency=pair.quote,
    )
    db.add(order)
    db.flush()
    return order


def _create_trade(
    db: Session,
    user: User,
    pair: TradingPair,
    order: Optional[Order],
    market_type: str,
    side: str,
    price: Decimal,
    qty: Decimal,
    fee: Decimal,
    realized_pnl: Decimal = ZERO,
    role: str = "taker",
) -> Trade:
    trade = Trade(
        trade_no=new_trade_no(),
        order_id=order.id if order else None,
        user_id=user.id,
        symbol=pair.symbol,
        market_type=market_type,
        side=side,
        price=price,
        qty=qty,
        quote_qty=m(price * qty),
        fee=fee,
        fee_currency=pair.quote,
        realized_pnl=m(realized_pnl),
        role=role,
    )
    db.add(trade)
    return trade


def _mark_filled(order: Order, filled_qty: Decimal, avg_price: Decimal, fee: Decimal, realized_pnl: Decimal = ZERO) -> None:
    order.filled_qty = filled_qty
    order.avg_price = avg_price
    order.fee = m(fee)
    order.realized_pnl = m(realized_pnl)
    order.status = "filled"
    order.filled_at = now_utc()
    order.updated_at = now_utc()


# ------------------------------------------------------------------ spot trading
def _spot_buy(
    db: Session,
    user: User,
    pair: TradingPair,
    order: Order,
    qty: Decimal,
    price: Decimal,
    fee_rate: Decimal,
    role: str,
) -> Decimal:
    notional = m(price * qty)
    fee = m(notional * fee_rate)
    total = notional + fee
    adjust_available(db, user.id, "spot", pair.quote, -total, "trade_buy", f"现货买入 {pair.base} {qty} @ {price}", order.order_no)
    adjust_available(db, user.id, "spot", pair.base, qty, "trade_buy", f"现货买入 {pair.base} {qty} @ {price}", order.order_no)
    _create_trade(db, user, pair, order, "spot", "buy", price, qty, fee, ZERO, role)
    return fee


def _spot_sell(
    db: Session,
    user: User,
    pair: TradingPair,
    order: Order,
    qty: Decimal,
    price: Decimal,
    fee_rate: Decimal,
    role: str,
) -> Decimal:
    notional = m(price * qty)
    fee = m(notional * fee_rate)
    proceeds = notional - fee
    adjust_available(db, user.id, "spot", pair.base, -qty, "trade_sell", f"现货卖出 {pair.base} {qty} @ {price}", order.order_no)
    adjust_available(db, user.id, "spot", pair.quote, proceeds, "trade_sell", f"现货卖出 {pair.base} {qty} @ {price}，手续费 {fee}", order.order_no)
    _create_trade(db, user, pair, order, "spot", "sell", price, qty, fee, ZERO, role)
    return fee


def place_spot_order(
    db: Session,
    user: User,
    symbol: str,
    side: str,
    order_type: str,
    qty: Any,
    price: Any = None,
) -> Order:
    pair = get_pair(db, symbol)
    if not pair.spot_enabled:
        raise TradeError("该交易对暂未开放现货交易")
    side = side.lower()
    order_type = order_type.lower()
    if side not in ("buy", "sell"):
        raise TradeError("无效的交易方向")
    if order_type not in ("market", "limit"):
        raise TradeError("无效的订单类型")
    maker_fee, taker_fee = fee_rates(user, pair, "spot")
    last = q_price(pair, market.get_price(pair.symbol))
    if last <= 0:
        raise TradeError("当前无法获取有效行情价格")

    if order_type == "market":
        q = validate_qty(pair, qty, last)
        order = _create_order(db, user, pair, "spot", side, "market", q, None)
        fee_rate = taker_fee
        fee = _spot_buy(db, user, pair, order, q, last, fee_rate, "taker") if side == "buy" else _spot_sell(db, user, pair, order, q, last, fee_rate, "taker")
        _mark_filled(order, q, last, fee)
        return order

    limit_price = q_price(pair, price)
    if limit_price <= 0:
        raise TradeError("限价必须大于 0")
    q = validate_qty(pair, qty, limit_price)
    if side == "buy":
        reserve = m(limit_price * q) + m(m(limit_price * q) * maker_fee)
        freeze_funds(db, user.id, "spot", pair.quote, reserve)
        order = _create_order(db, user, pair, "spot", "buy", "limit", q, limit_price, frozen_amount=reserve, frozen_currency=pair.quote)
    else:
        freeze_funds(db, user.id, "spot", pair.base, q)
        order = _create_order(db, user, pair, "spot", "sell", "limit", q, limit_price, frozen_amount=q, frozen_currency=pair.base)
    # A limit order that immediately crosses the market fills at once.
    try_fill_spot_order(db, user, pair, order, maker_fee, maker_fee)
    return order


def try_fill_spot_order(db: Session, user: User, pair: TradingPair, order: Order, maker_fee: Decimal, taker_fee: Decimal) -> bool:
    if order.status not in ("open", "partial"):
        return False
    last = q_price(pair, market.get_price(pair.symbol))
    remaining = dec(order.qty) - dec(order.filled_qty)
    if remaining <= 0:
        return False
    if order.side == "buy":
        if last > dec(order.price):
            return False
        exec_price = min(dec(order.price), last)
    else:
        if last < dec(order.price):
            return False
        exec_price = max(dec(order.price), last)
    # release the freeze first, then settle through the standard balance checks
    if dec(order.frozen_amount) > 0 and order.frozen_currency:
        unfreeze_funds(db, user.id, "spot", order.frozen_currency, dec(order.frozen_amount))
        order.frozen_amount = ZERO
    role = "taker" if exec_price != dec(order.price) else "maker"
    fee_rate = maker_fee
    if order.side == "buy":
        fee = _spot_buy(db, user, pair, order, remaining, exec_price, fee_rate, role)
    else:
        fee = _spot_sell(db, user, pair, order, remaining, exec_price, fee_rate, role)
    _mark_filled(order, dec(order.qty), exec_price, fee)
    return True


# ---------------------------------------------------------- positions (shared)
def _funding_boundary(now: Optional[datetime] = None) -> datetime:
    now = now or now_utc()
    hours = settings.FUNDING_INTERVAL_HOURS or 8
    if hours > 0 and 24 % hours == 0:
        slot = now.hour // hours
        return now.replace(hour=slot * hours, minute=0, second=0, microsecond=0)
    return now - timedelta(hours=hours)


def compute_liq_price(pos: Position, effective_margin: Optional[Decimal] = None) -> Decimal:
    entry = dec(pos.entry_price)
    qty = dec(pos.qty)
    margin = dec(pos.margin if effective_margin is None else effective_margin)
    mmr = settings.MAINTENANCE_MARGIN_RATE
    if qty <= 0:
        return ZERO
    if pos.side == "long":
        liq = (entry * qty - margin) / (qty * (D1 - mmr))
        return max(ZERO, p12(liq))
    liq = (margin + entry * qty) / (qty * (D1 + mmr))
    return max(ZERO, p12(liq))


def compute_upnl(pos: Position, mark: Decimal) -> Decimal:
    qty = dec(pos.qty)
    entry = dec(pos.entry_price)
    if pos.side == "long":
        return m((mark - entry) * qty)
    return m((entry - mark) * qty)


def _refresh_position_liq(pos: Position, available: Decimal) -> None:
    eff = dec(pos.margin) + (max(ZERO, available) if pos.margin_mode == "cross" else ZERO)
    pos.liq_price = compute_liq_price(pos, eff)


def _open_position_fill(
    db: Session,
    user: User,
    pair: TradingPair,
    market_type: str,
    side: str,
    qty: Decimal,
    price: Decimal,
    leverage: int,
    margin_mode: str,
    tp_price: Optional[Decimal],
    sl_price: Optional[Decimal],
    fee_rate: Decimal,
    role: str,
    order: Optional[Order],
) -> dict:
    account = "futures" if market_type == "futures" else "spot"
    notional = m(price * qty)
    margin = m(notional / Decimal(leverage))
    fee = m(notional * fee_rate)
    total = margin + fee
    bal = get_or_create_balance(db, user.id, account, USDT, lock=True)
    if dec(bal.available) < total:
        label = "合约" if market_type == "futures" else "杠杆"
        raise TradeError(f"{label}账户 USDT 可用余额不足，需要 {total:.4f} USDT（保证金 {margin:.4f} + 手续费 {fee:.4f}）")
    ref = order.order_no if order else None
    adjust_available(db, user.id, account, USDT, -margin, "margin_lock", f"{'合约' if market_type == 'futures' else '杠杆'}开仓保证金 {pair.symbol}", ref)
    if fee > 0:
        adjust_available(db, user.id, account, USDT, -fee, "fee", f"{'合约' if market_type == 'futures' else '杠杆'}开仓手续费 {pair.symbol}", ref)

    pos = _get_open_position(db, user.id, pair.symbol, market_type, lock=True)
    if pos and pos.side == side:
        old_qty = dec(pos.qty)
        old_entry = dec(pos.entry_price)
        new_qty = old_qty + qty
        pos.entry_price = p12((old_entry * old_qty + price * qty) / new_qty)
        pos.qty = new_qty
        pos.margin = m(dec(pos.margin) + margin)
        pos.borrowed = m(dec(pos.borrowed) + (notional - margin if market_type == "leverage" else ZERO))
        pos.fee = m(dec(pos.fee) + fee)
        pos.mark_price = price
        pos.leverage = max(1, int(round(float(new_qty * pos.entry_price / dec(pos.margin))))) if dec(pos.margin) > 0 else leverage
        pos.margin_mode = margin_mode
        if tp_price is not None:
            pos.tp_price = tp_price
        if sl_price is not None:
            pos.sl_price = sl_price
        pos.updated_at = now_utc()
    elif pos and pos.side != side:
        # Should be handled by caller (netting); defensive guard.
        raise TradeError("存在反向持仓，无法直接加仓")
    else:
        pos = Position(
            user_id=user.id,
            symbol=pair.symbol,
            market_type=market_type,
            side=side,
            margin_mode=margin_mode,
            leverage=leverage,
            qty=qty,
            entry_price=p12(price),
            mark_price=price,
            margin=margin,
            borrowed=m(notional - margin) if market_type == "leverage" else ZERO,
            fee=fee,
            tp_price=tp_price,
            sl_price=sl_price,
            status="open",
            last_funding_at=_funding_boundary(),
        )
        db.add(pos)
        db.flush()
    bal = get_balance(db, user.id, account, USDT, lock=False)
    _refresh_position_liq(pos, dec(bal.available) if bal else ZERO)
    trade_side = "buy" if side == "long" else "sell"
    _create_trade(db, user, pair, order, market_type, trade_side, price, qty, fee, ZERO, role)
    return {"fee": fee, "margin": margin, "realized_pnl": ZERO, "notional": notional}


def _close_position_fill(
    db: Session,
    user: User,
    pair: TradingPair,
    pos: Position,
    qty: Decimal,
    price: Decimal,
    fee_rate: Decimal,
    reason: str,
    order: Optional[Order],
    trade_side: Optional[str] = None,
    role: str = "taker",
    liquidation: bool = False,
) -> dict:
    """Close (part of) a position, settle PnL into the account and write ledger rows."""
    close_qty = min(qty, dec(pos.qty))
    if close_qty <= 0:
        raise TradeError("平仓数量必须大于 0")
    ratio = close_qty / dec(pos.qty)
    margin_part = m(dec(pos.margin) * ratio)
    borrowed_part = m(dec(pos.borrowed) * ratio)
    entry = dec(pos.entry_price)
    gross = m((price - entry) * close_qty) if pos.side == "long" else m((entry - price) * close_qty)
    fee = m(price * close_qty * fee_rate)
    account = "futures" if pos.market_type == "futures" else "spot"
    ref = order.order_no if order else None
    label = "合约" if pos.market_type == "futures" else "杠杆"

    payout = margin_part + gross - fee
    absorbed = ZERO
    if payout < 0:
        if liquidation and pos.margin_mode == "cross":
            bal = get_or_create_balance(db, user.id, account, USDT, lock=True)
            absorbed = min(max(dec(bal.available), ZERO), -payout)
        gross = -(margin_part - fee + absorbed)

    # Sequential ledger settlement. margin_release is credited first so that a
    # losing close can never make the available balance negative.
    if margin_part > 0:
        adjust_available(db, user.id, account, USDT, margin_part, "margin_release", f"{label}平仓释放保证金 {pair.symbol}", ref)
    if gross != 0:
        adjust_available(db, user.id, account, USDT, gross, "realized_pnl", f"{label}平仓已实现盈亏 {pair.symbol} ({reason})", ref)
    if fee > 0:
        adjust_available(db, user.id, account, USDT, -fee, "fee", f"{label}平仓手续费 {pair.symbol}", ref)

    pos.realized_pnl = m(dec(pos.realized_pnl) + gross - fee)
    pos.fee = m(dec(pos.fee) + fee)
    pos.margin = max(ZERO, m(dec(pos.margin) - margin_part))
    pos.borrowed = max(ZERO, m(dec(pos.borrowed) - borrowed_part))
    pos.qty = max(ZERO, dec(pos.qty) - close_qty)
    pos.mark_price = price
    pos.updated_at = now_utc()
    if pos.qty <= 0:
        pos.qty = ZERO
        pos.margin = ZERO
        pos.borrowed = ZERO
        pos.status = "liquidated" if liquidation else "closed"
        pos.close_reason = reason
        pos.closed_at = now_utc()
        pos.liq_price = None
    else:
        bal = get_balance(db, user.id, account, USDT, lock=False)
        _refresh_position_liq(pos, dec(bal.available) if bal else ZERO)

    side = trade_side or ("sell" if pos.side == "long" else "buy")
    _create_trade(db, user, pair, order, pos.market_type, side, price, close_qty, fee, gross - fee, role)
    return {
        "qty": close_qty,
        "gross": gross,
        "fee": fee,
        "net": gross - fee,
        "margin_released": margin_part,
        "absorbed": absorbed,
        "price": price,
    }


def _execute_position_fill(
    db: Session,
    user: User,
    pair: TradingPair,
    order: Order,
    fill_qty: Decimal,
    price: Decimal,
    fee_rate: Decimal,
    role: str,
) -> Order:
    """Execute an opening / closing / netting fill for leverage or futures orders."""
    market_type = order.market_type
    target_side = "long" if order.side == "buy" else "short"
    remaining = fill_qty
    fee_total = dec(order.fee)
    realized_total = dec(order.realized_pnl)
    filled_before = dec(order.filled_qty)
    notional_total = dec(order.avg_price or 0) * filled_before
    reason = "order_close" if order.reduce_only else "order_netting"

    pos = _get_open_position(db, user.id, pair.symbol, market_type, lock=True)
    if pos and pos.side != target_side:
        close_qty = min(remaining, dec(pos.qty))
        res = _close_position_fill(
            db, user, pair, pos, close_qty, price, fee_rate, reason, order,
            trade_side=order.side, role=role, liquidation=False,
        )
        fee_total += res["fee"]
        realized_total += res["net"]
        notional_total += price * close_qty
        remaining -= close_qty
        if remaining > 0:
            pos = _get_open_position(db, user.id, pair.symbol, market_type, lock=True)

    if remaining > 0 and not order.reduce_only:
        if pos and pos.side != target_side:
            raise TradeError("持仓状态发生变化，请重试")
        res = _open_position_fill(
            db, user, pair, market_type, target_side, remaining, price,
            order.leverage, order.margin_mode, order.tp_price, order.sl_price,
            fee_rate, role, order,
        )
        fee_total += res["fee"]
        notional_total += price * remaining
        remaining = ZERO

    filled_now = fill_qty - remaining
    order.filled_qty = filled_before + filled_now
    order.fee = m(fee_total)
    order.realized_pnl = m(realized_total)
    order.avg_price = m(notional_total / order.filled_qty) if order.filled_qty > 0 else None
    order.updated_at = now_utc()
    if order.filled_qty >= dec(order.qty):
        order.status = "filled"
        order.filled_at = now_utc()
    elif order.reduce_only:
        order.status = "canceled"
        order.reject_reason = "当前可平仓位小于委托数量，超出部分已自动撤销"
        order.filled_at = now_utc()
    elif filled_now > 0:
        order.status = "partial"
    else:
        order.status = "canceled"
        order.reject_reason = "当前没有可平仓位，订单已自动撤销"
        order.filled_at = now_utc()
    return order


def _try_fill_limit_position_order(db: Session, user: User, pair: TradingPair, order: Order, fee_rate: Decimal) -> bool:
    if order.status not in ("open", "partial"):
        return False
    last = q_price(pair, market.get_price(pair.symbol))
    limit = dec(order.price)
    if order.side == "buy":
        if last > limit:
            return False
        exec_price = min(limit, last)
    else:
        if last < limit:
            return False
        exec_price = max(limit, last)
    remaining = dec(order.qty) - dec(order.filled_qty)
    if remaining <= 0:
        return False
    account = "futures" if order.market_type == "futures" else "spot"
    if dec(order.frozen_amount) > 0:
        unfreeze_funds(db, user.id, account, order.frozen_currency or USDT, dec(order.frozen_amount))
        order.frozen_amount = ZERO
    # For reduce-only orders we can never open a new position.
    _execute_position_fill(db, user, pair, order, remaining, exec_price, fee_rate, "maker")
    return True


# ------------------------------------------------------------- leverage orders
def place_leverage_order(
    db: Session,
    user: User,
    symbol: str,
    side: str,
    order_type: str,
    qty: Any,
    price: Any = None,
    leverage: Any = 3,
    margin_mode: str = "isolated",
    tp_price: Any = None,
    sl_price: Any = None,
) -> Order:
    pair = get_pair(db, symbol)
    if not pair.leverage_enabled:
        raise TradeError("该交易对暂未开放杠杆交易")
    side = side.lower()
    order_type = order_type.lower()
    if side not in ("buy", "sell"):
        raise TradeError("无效的交易方向")
    if order_type not in ("market", "limit"):
        raise TradeError("无效的订单类型")
    lev = validate_leverage(user, pair, "leverage", leverage)
    mode = validate_margin_mode(margin_mode)
    maker_fee, taker_fee = fee_rates(user, pair, "leverage")
    last = q_price(pair, market.get_price(pair.symbol))
    tp = q_price(pair, tp_price) if tp_price not in (None, "") else None
    sl = q_price(pair, sl_price) if sl_price not in (None, "") else None

    if order_type == "market":
        q = validate_qty(pair, qty, last)
        order = _create_order(db, user, pair, "leverage", side, "market", q, None, leverage=lev, margin_mode=mode, tp_price=tp, sl_price=sl)
        _execute_position_fill(db, user, pair, order, q, last, taker_fee, "taker")
        return order

    limit_price = q_price(pair, price)
    if limit_price <= 0:
        raise TradeError("限价必须大于 0")
    q = validate_qty(pair, qty, limit_price)
    notional = m(limit_price * q)
    reserve = m(notional / Decimal(lev)) + m(notional * maker_fee)
    freeze_funds(db, user.id, "spot", USDT, reserve)
    order = _create_order(
        db, user, pair, "leverage", side, "limit", q, limit_price,
        leverage=lev, margin_mode=mode, tp_price=tp, sl_price=sl,
        frozen_amount=reserve, frozen_currency=USDT,
    )
    _try_fill_limit_position_order(db, user, pair, order, maker_fee)
    return order


# -------------------------------------------------------------- futures orders
def place_futures_order(
    db: Session,
    user: User,
    symbol: str,
    side: str,
    order_type: str,
    qty: Any,
    price: Any = None,
    leverage: Any = 10,
    margin_mode: str = "isolated",
    reduce_only: bool = False,
    tp_price: Any = None,
    sl_price: Any = None,
) -> Order:
    pair = get_pair(db, symbol)
    if not pair.futures_enabled:
        raise TradeError("该交易对暂未开放永续合约")
    side = side.lower()
    order_type = order_type.lower()
    if side not in ("buy", "sell"):
        raise TradeError("无效的交易方向")
    if order_type not in ("market", "limit"):
        raise TradeError("无效的订单类型")
    lev = validate_leverage(user, pair, "futures", leverage)
    mode = validate_margin_mode(margin_mode)
    maker_fee, taker_fee = fee_rates(user, pair, "futures")
    last = q_price(pair, market.get_price(pair.symbol))
    tp = q_price(pair, tp_price) if tp_price not in (None, "") else None
    sl = q_price(pair, sl_price) if sl_price not in (None, "") else None
    target_side = "long" if side == "buy" else "short"

    if order_type == "market":
        q = validate_qty(pair, qty, last)
        if reduce_only:
            pos = _get_open_position(db, user.id, pair.symbol, "futures", lock=True)
            if not pos or pos.side == target_side:
                raise TradeError("当前没有可平仓的合约持仓")
            q = min(q, dec(pos.qty))
            if q < dec(pair.min_qty):
                raise TradeError("平仓数量低于最小下单数量")
        order = _create_order(
            db, user, pair, "futures", side, "market", q, None,
            leverage=lev, margin_mode=mode, reduce_only=reduce_only, tp_price=tp, sl_price=sl,
        )
        _execute_position_fill(db, user, pair, order, q, last, taker_fee, "taker")
        return order

    limit_price = q_price(pair, price)
    if limit_price <= 0:
        raise TradeError("限价必须大于 0")
    q = validate_qty(pair, qty, limit_price)
    if reduce_only:
        pos = _get_open_position(db, user.id, pair.symbol, "futures", lock=True)
        if not pos or pos.side == target_side:
            raise TradeError("当前没有可平仓的合约持仓，无法设置只减仓委托")
        order = _create_order(
            db, user, pair, "futures", side, "limit", q, limit_price,
            leverage=lev, margin_mode=mode, reduce_only=True, tp_price=tp, sl_price=sl,
        )
    else:
        notional = m(limit_price * q)
        reserve = m(notional / Decimal(lev)) + m(notional * maker_fee)
        freeze_funds(db, user.id, "futures", USDT, reserve)
        order = _create_order(
            db, user, pair, "futures", side, "limit", q, limit_price,
            leverage=lev, margin_mode=mode, reduce_only=False, tp_price=tp, sl_price=sl,
            frozen_amount=reserve, frozen_currency=USDT,
        )
    _try_fill_limit_position_order(db, user, pair, order, maker_fee)
    return order


# -------------------------------------------------------------- cancel orders
def cancel_order(db: Session, user: User, order_id: int) -> Order:
    order = db.scalars(
        select(Order).where(Order.id == order_id, Order.user_id == user.id).with_for_update()
    ).first()
    if not order:
        raise TradeError("订单不存在")
    if order.status not in ("open", "partial"):
        raise TradeError("当前订单状态不可撤销")
    if dec(order.frozen_amount) > 0 and order.frozen_currency:
        account = "futures" if order.market_type == "futures" else "spot"
        unfreeze_funds(db, user.id, account, order.frozen_currency, dec(order.frozen_amount))
        order.frozen_amount = ZERO
    order.status = "canceled"
    order.updated_at = now_utc()
    return order


def cancel_all_orders(db: Session, user: User, symbol: Optional[str] = None, market_type: Optional[str] = None) -> int:
    stmt = select(Order).where(Order.user_id == user.id, Order.status.in_(["open", "partial"]))
    if symbol:
        stmt = stmt.where(Order.symbol == symbol.upper())
    if market_type:
        stmt = stmt.where(Order.market_type == market_type)
    ids = [o.id for o in db.scalars(stmt.with_for_update()).all()]
    count = 0
    for oid in ids:
        try:
            cancel_order(db, user, oid)
            count += 1
        except TradeError:
            continue
    return count


# ------------------------------------------------------------- close / manage
def _new_close_order(db: Session, user: User, pair: TradingPair, pos: Position, qty: Decimal, price: Decimal, reason: str, fee_rate: Decimal, liquidation: bool = False) -> Order:
    order = _create_order(
        db, user, pair, pos.market_type,
        "sell" if pos.side == "long" else "buy",
        "market", qty, None, leverage=pos.leverage, margin_mode=pos.margin_mode,
        reduce_only=True,
    )
    res = _close_position_fill(
        db, user, pair, pos, qty, price, fee_rate, reason, order,
        trade_side="sell" if pos.side == "long" else "buy", role="taker", liquidation=liquidation,
    )
    _mark_filled(order, res["qty"], price, res["fee"], res["net"])
    order.realized_pnl = m(res["net"])
    if liquidation:
        order.reject_reason = reason
    return order


def close_position(db: Session, user: User, position_id: int, qty: Any = None, reason: str = "manual") -> dict:
    pos = db.scalars(
        select(Position).where(Position.id == position_id, Position.user_id == user.id).with_for_update()
    ).first()
    if not pos:
        raise TradeError("持仓不存在")
    if pos.status != "open":
        raise TradeError("持仓已平仓")
    pair = get_pair(db, pos.symbol)
    price = q_price(pair, market.get_price(pos.symbol))
    close_qty = dec(pos.qty) if qty in (None, "") else q_qty(pair, qty)
    if close_qty <= 0:
        raise TradeError("平仓数量必须大于 0")
    if close_qty > dec(pos.qty):
        raise TradeError("平仓数量超过持仓数量")
    _, taker_fee = fee_rates(user, pair, pos.market_type)
    order = _new_close_order(db, user, pair, pos, close_qty, price, reason, taker_fee, liquidation=False)
    return {"position": pos, "order": order, "price": price, "qty": close_qty, "realized_pnl": dec(order.realized_pnl), "fee": dec(order.fee)}


def add_position_margin(db: Session, user: User, position_id: int, amount: Any) -> Position:
    pos = db.scalars(
        select(Position).where(Position.id == position_id, Position.user_id == user.id).with_for_update()
    ).first()
    if not pos or pos.status != "open":
        raise TradeError("持仓不存在或已平仓")
    amt = m(amount)
    if amt <= 0:
        raise TradeError("追加保证金金额必须大于 0")
    account = "futures" if pos.market_type == "futures" else "spot"
    adjust_available(db, user.id, account, USDT, -amt, "margin_add", f"追加保证金 {pos.symbol}", str(pos.id))
    pos.margin = m(dec(pos.margin) + amt)
    pos.updated_at = now_utc()
    bal = get_balance(db, user.id, account, USDT, lock=False)
    _refresh_position_liq(pos, dec(bal.available) if bal else ZERO)
    return pos


def update_position_tpsl(db: Session, user: User, position_id: int, tp_price: Any = None, sl_price: Any = None) -> Position:
    pos = db.scalars(
        select(Position).where(Position.id == position_id, Position.user_id == user.id).with_for_update()
    ).first()
    if not pos or pos.status != "open":
        raise TradeError("持仓不存在或已平仓")
    pair = get_pair(db, pos.symbol)
    mark = market.get_price(pos.symbol)
    tp = q_price(pair, tp_price) if tp_price not in (None, "") else None
    sl = q_price(pair, sl_price) if sl_price not in (None, "") else None
    if tp is not None and tp > 0:
        if pos.side == "long" and tp <= mark:
            raise TradeError("多头止盈价应高于当前标记价格")
        if pos.side == "short" and tp >= mark:
            raise TradeError("空头止盈价应低于当前标记价格")
    if sl is not None and sl > 0:
        if pos.side == "long" and sl >= mark:
            raise TradeError("多头止损价应低于当前标记价格")
        if pos.side == "short" and sl <= mark:
            raise TradeError("空头止损价应高于当前标记价格")
    pos.tp_price = tp if tp and tp > 0 else None
    pos.sl_price = sl if sl and sl > 0 else None
    pos.updated_at = now_utc()
    return pos


# ------------------------------------------------------- matching & risk loops
def try_fill_spot_limit(db: Session, order: Order) -> None:
    user = db.get(User, order.user_id)
    if not user:
        return
    pair = get_pair(db, order.symbol)
    maker_fee, _ = fee_rates(user, pair, "spot")
    try_fill_spot_order(db, user, pair, order, maker_fee, maker_fee)


def matching_engine_tick(db: Session) -> int:
    """Scan resting limit orders and fill those crossed by the latest market price."""
    filled = 0
    orders = db.scalars(
        select(Order).where(Order.status.in_(["open", "partial"])).order_by(Order.created_at).limit(200)
    ).all()
    for order in orders:
        try:
            # Lock and refresh the order in a nested transaction so one failure cannot poison the batch.
            with db.begin_nested():
                locked = db.scalars(select(Order).where(Order.id == order.id).with_for_update()).first()
                if not locked or locked.status not in ("open", "partial"):
                    continue
                user = db.get(User, locked.user_id)
                if not user or user.status != "active":
                    continue
                pair = db.get(TradingPair, locked.symbol)
                if not pair:
                    continue
                if locked.market_type == "spot":
                    maker_fee, _ = fee_rates(user, pair, "spot")
                    if try_fill_spot_order(db, user, pair, locked, maker_fee, maker_fee):
                        filled += 1
                else:
                    maker_fee, _ = fee_rates(user, pair, locked.market_type)
                    if _try_fill_limit_position_order(db, user, pair, locked, maker_fee):
                        filled += 1
            db.commit()
        except TradeError as exc:
            db.rollback()
            logger.info("Limit order %s could not fill: %s", order.order_no, exc)
            try:
                with db.begin_nested():
                    locked = db.scalars(select(Order).where(Order.id == order.id).with_for_update()).first()
                    if locked and locked.status in ("open", "partial"):
                        if dec(locked.frozen_amount) > 0 and locked.frozen_currency:
                            account = "futures" if locked.market_type == "futures" else "spot"
                            unfreeze_funds(db, locked.user_id, account, locked.frozen_currency, dec(locked.frozen_amount))
                            locked.frozen_amount = ZERO
                        locked.status = "canceled"
                        locked.reject_reason = str(exc)[:250]
                        locked.updated_at = now_utc()
                db.commit()
            except Exception:
                db.rollback()
        except Exception as exc:  # pragma: no cover
            db.rollback()
            logger.exception("Matching engine error for order %s: %s", order.order_no, exc)
    return filled


def _liquidate_position(db: Session, user: User, pair: TradingPair, pos: Position, mark: Decimal, reason: str) -> None:
    _, taker_fee = fee_rates(user, pair, pos.market_type)
    margin_at_risk = m(dec(pos.margin))
    side, qty = pos.side, dec(pos.qty)
    order = _new_close_order(db, user, pair, pos, qty, mark, "liquidation", taker_fee, liquidation=True)
    loss = max(ZERO, -dec(order.realized_pnl))
    db.add(LiquidationLog(
        user_id=user.id, position_id=pos.id, symbol=pos.symbol, market_type=pos.market_type,
        side=side, qty=qty, price=mark, margin=margin_at_risk,
        loss=m(loss), reason=reason,
    ))
    logger.info("Liquidated position %s user=%s symbol=%s reason=%s pnl=%s", pos.id, user.id, pos.symbol, reason, order.realized_pnl)


def _close_with_reason(db: Session, user: User, pos: Position, mark: Decimal, reason: str, liquidation: bool = False) -> None:
    pair = db.get(TradingPair, pos.symbol)
    if not pair:
        return
    if liquidation:
        _liquidate_position(db, user, pair, pos, mark, reason)
    else:
        _, taker_fee = fee_rates(user, pair, pos.market_type)
        _new_close_order(db, user, pair, pos, dec(pos.qty), mark, reason, taker_fee, liquidation=False)


def risk_check_all(db: Session) -> int:
    """Check TP/SL, isolated liquidation lines and cross-account maintenance margins."""
    actions = 0
    now = now_utc()
    positions = db.scalars(select(Position).where(Position.status == "open").with_for_update(skip_locked=True)).all()
    if not positions:
        return 0

    # 1) mark-to-market + TP/SL
    for pos in list(positions):
        mark = q_price(db.get(TradingPair, pos.symbol), market.get_price(pos.symbol))
        pos.mark_price = mark
        pos.updated_at = now
        user = db.get(User, pos.user_id)
        if not user:
            continue
        tp, sl = pos.tp_price, pos.sl_price
        hit = None
        if pos.side == "long":
            if tp is not None and mark >= dec(tp):
                hit = "take_profit"
            elif sl is not None and mark <= dec(sl):
                hit = "stop_loss"
        else:
            if tp is not None and mark <= dec(tp):
                hit = "take_profit"
            elif sl is not None and mark >= dec(sl):
                hit = "stop_loss"
        if hit:
            try:
                with db.begin_nested():
                    _close_with_reason(db, user, pos, mark, hit, liquidation=False)
                actions += 1
            except Exception as exc:
                logger.warning("TP/SL close failed pos=%s: %s", pos.id, exc)

    db.flush()
    # 2) isolated positions: margin + unrealized <= maintenance margin
    isolated = db.scalars(
        select(Position).where(Position.status == "open", Position.margin_mode == "isolated").with_for_update(skip_locked=True)
    ).all()
    mmr = settings.MAINTENANCE_MARGIN_RATE
    for pos in isolated:
        user = db.get(User, pos.user_id)
        if not user:
            continue
        mark = dec(pos.mark_price or market.get_price(pos.symbol))
        upnl = compute_upnl(pos, mark)
        maintenance = m(mark * dec(pos.qty) * mmr)
        if dec(pos.margin) + upnl <= maintenance or (pos.liq_price and ((pos.side == "long" and mark <= dec(pos.liq_price)) or (pos.side == "short" and mark >= dec(pos.liq_price)))):
            try:
                with db.begin_nested():
                    _close_with_reason(db, user, pos, mark, "逐仓保证金不足，触发强平", liquidation=True)
                actions += 1
            except Exception as exc:
                logger.warning("Isolated liquidation failed pos=%s: %s", pos.id, exc)

    db.flush()
    # 3) cross positions grouped per user + market type
    cross = db.scalars(
        select(Position).where(Position.status == "open", Position.margin_mode == "cross").with_for_update(skip_locked=True)
    ).all()
    groups: dict[tuple[int, str], list[Position]] = {}
    for pos in cross:
        groups.setdefault((pos.user_id, pos.market_type), []).append(pos)
    for (user_id, market_type), group in groups.items():
        user = db.get(User, user_id)
        if not user:
            continue
        account = "futures" if market_type == "futures" else "spot"
        bal = get_or_create_balance(db, user_id, account, USDT, lock=True)
        margin_sum = sum((dec(p.margin) for p in group), ZERO)
        upnl_sum = sum((compute_upnl(p, dec(p.mark_price or market.get_price(p.symbol))) for p in group), ZERO)
        maint_sum = sum((m(dec(p.mark_price or market.get_price(p.symbol)) * dec(p.qty) * mmr) for p in group), ZERO)
        equity = dec(bal.available) + margin_sum + upnl_sum
        if equity <= maint_sum:
            for pos in sorted(group, key=lambda p: compute_upnl(p, dec(p.mark_price or 0))):
                if pos.status != "open":
                    continue
                try:
                    with db.begin_nested():
                        mark = dec(pos.mark_price or market.get_price(pos.symbol))
                        _close_with_reason(db, user, pos, mark, "全仓保证金率不足，触发强平", liquidation=True)
                    actions += 1
                except Exception as exc:
                    logger.warning("Cross liquidation failed pos=%s: %s", pos.id, exc)
    return actions


def settle_funding(db: Session, force: bool = False) -> int:
    """Settle perpetual funding for all open futures positions due at the current boundary."""
    boundary = _funding_boundary(now_utc())
    positions = db.scalars(select(Position).where(Position.status == "open", Position.market_type == "futures").with_for_update(skip_locked=True)).all()
    count = 0
    for pos in positions:
        if not force and pos.last_funding_at and pos.last_funding_at >= boundary:
            continue
        mark = market.get_price(pos.symbol)
        rate = Decimal(str(market.get_funding_rate(pos.symbol)))
        payment = m(mark * dec(pos.qty) * rate)
        delta = -payment if pos.side == "long" else payment
        adjust_available(
            db, pos.user_id, "futures", USDT, delta, "funding_fee",
            f"资金费结算 {pos.symbol} 费率 {rate * 100:.4f}%", str(pos.id), allow_negative=True,
        )
        pos.funding_fee = m(dec(pos.funding_fee) + delta)
        pos.last_funding_at = now_utc() if force else boundary
        count += 1
    return count


# -------------------------------------------------------------------- overview
def price_in_usdt(db: Session, currency: str) -> Decimal:
    if currency == USDT:
        return D1
    ticker = market.get_ticker(f"{currency}-USDT")
    if ticker:
        return Decimal(str(ticker["last"]))
    ticker = market.get_ticker(f"{currency}-USDC")
    if ticker:
        return Decimal(str(ticker["last"]))
    return ZERO


def position_view(pos: Position, available: Decimal, ticker: Optional[dict] = None) -> dict:
    ticker = ticker or market.get_ticker(pos.symbol) or {"last": float(pos.mark_price or pos.entry_price)}
    mark = q_price(market.pairs[pos.symbol], ticker["last"]) if pos.symbol in market.pairs else dec(ticker["last"])
    upnl = compute_upnl(pos, mark)
    eff_margin = dec(pos.margin) + (max(ZERO, available) if pos.margin_mode == "cross" else ZERO)
    liq = compute_liq_price(pos, eff_margin)
    maintenance = m(mark * dec(pos.qty) * settings.MAINTENANCE_MARGIN_RATE)
    margin_with_pnl = dec(pos.margin) + upnl
    margin_ratio = (maintenance / margin_with_pnl * 100) if margin_with_pnl > 0 else Decimal("999")
    roe = (upnl / dec(pos.margin) * 100) if dec(pos.margin) > 0 else ZERO
    return {
        "mark_price": float(mark),
        "unrealized_pnl": float(upnl),
        "unrealized_pnl_pct": float(roe),
        "liq_price": float(liq),
        "notional": float(mark * dec(pos.qty)),
        "maintenance_margin": float(maintenance),
        "margin_ratio": float(margin_ratio),
        "effective_margin": float(eff_margin),
        "margin": float(pos.margin),
        "funding_fee": float(pos.funding_fee),
        "realized_pnl": float(pos.realized_pnl),
        "fee": float(pos.fee),
        "entry_price": float(pos.entry_price),
        "borrowed": float(pos.borrowed),
    }


def get_overview(db: Session, user: User) -> dict:
    balances = db.scalars(select(Balance).where(Balance.user_id == user.id)).all()
    positions = db.scalars(select(Position).where(Position.user_id == user.id, Position.status == "open").order_by(Position.opened_at.desc())).all()

    futures_usdt_available = ZERO
    spot_usdt_available = ZERO
    for b in balances:
        if b.currency == USDT and b.account_type == "futures":
            futures_usdt_available = dec(b.available)
        if b.currency == USDT and b.account_type == "spot":
            spot_usdt_available = dec(b.available)

    accounts: dict[str, dict] = {
        "spot": {"account_type": "spot", "label": "现货账户", "value_usdt": 0.0, "balances": []},
        "futures": {"account_type": "futures", "label": "合约账户", "value_usdt": 0.0, "balances": []},
        "funding": {"account_type": "funding", "label": "资金账户", "value_usdt": 0.0, "balances": []},
    }
    acct_totals = {"spot": ZERO, "futures": ZERO, "funding": ZERO}
    spot_total = ZERO
    funding_total = ZERO
    futures_wallet = ZERO
    for b in balances:
        price = price_in_usdt(db, b.currency)
        total_units = dec(b.available) + dec(b.frozen)
        value = m(total_units * price)
        if value <= 0 and dec(b.available) == 0 and dec(b.frozen) == 0:
            continue
        accounts[b.account_type]["balances"].append({
            "currency": b.currency,
            "available": float(b.available),
            "frozen": float(b.frozen),
            "total": float(total_units),
            "price_usdt": float(price),
            "value_usdt": float(value),
        })
        acct_totals[b.account_type] = acct_totals.get(b.account_type, ZERO) + value
        if b.account_type == "spot":
            spot_total += value
        elif b.account_type == "funding":
            funding_total += value
        elif b.account_type == "futures":
            futures_wallet += value

    pos_views = []
    upnl_total = ZERO
    margin_total = ZERO
    for pos in positions:
        available = futures_usdt_available if pos.market_type == "futures" else spot_usdt_available
        v = position_view(pos, available)
        upnl_total += dec(v["unrealized_pnl"])
        margin_total += dec(pos.margin)
        v.update({
            "id": pos.id, "symbol": pos.symbol, "market_type": pos.market_type, "side": pos.side,
            "margin_mode": pos.margin_mode, "leverage": pos.leverage, "qty": float(pos.qty),
            "tp_price": float(pos.tp_price) if pos.tp_price is not None else None,
            "sl_price": float(pos.sl_price) if pos.sl_price is not None else None,
            "status": pos.status, "close_reason": pos.close_reason,
            "opened_at": pos.opened_at.isoformat() if pos.opened_at else None,
        })
        pos_views.append(v)

    futures_equity = futures_wallet + upnl_total
    total_asset = spot_total + futures_equity + funding_total
    accounts["spot"]["value_usdt"] = float(m(spot_total))
    accounts["futures"]["value_usdt"] = float(m(futures_equity))
    accounts["futures"]["wallet_balance"] = float(m(futures_wallet))
    accounts["futures"]["unrealized_pnl"] = float(m(upnl_total))
    accounts["futures"]["margin_used"] = float(m(margin_total))
    accounts["futures"]["available"] = float(m(futures_usdt_available))
    accounts["funding"]["value_usdt"] = float(m(funding_total))

    # PnL statistics from ledger
    entries = db.scalars(select(LedgerEntry).where(LedgerEntry.user_id == user.id, LedgerEntry.type.in_(["realized_pnl", "funding_fee", "fee"]))).all()
    realized_net = sum((dec(e.amount) for e in entries), ZERO)
    today_start = now_utc().replace(hour=0, minute=0, second=0, microsecond=0)
    today_net = sum((dec(e.amount) for e in entries if e.created_at and e.created_at >= today_start), ZERO)
    initial = settings.INITIAL_CAPITAL
    cumulative_pnl = total_asset - initial

    return {
        "total_asset": float(m(total_asset)),
        "spot_value": float(m(spot_total)),
        "futures_equity": float(m(futures_equity)),
        "funding_value": float(m(funding_total)),
        "available_usdt": float(m(spot_usdt_available + futures_usdt_available)),
        "unrealized_pnl": float(m(upnl_total)),
        "realized_pnl": float(m(realized_net)),
        "today_pnl": float(m(today_net + upnl_total)),
        "today_realized_pnl": float(m(today_net)),
        "cumulative_pnl": float(m(cumulative_pnl)),
        "cumulative_pnl_pct": float((cumulative_pnl / initial * 100) if initial else ZERO),
        "margin_used": float(m(margin_total)),
        "accounts": accounts,
        "positions": pos_views,
        "initial_capital": float(initial),
    }
