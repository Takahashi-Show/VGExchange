"""SQLAlchemy ORM models for VirtualGold Exchange."""
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from .database import Base

N = Numeric(38, 12)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(16), nullable=False, default="user")  # user | admin
    status = Column(String(16), nullable=False, default="active")  # active | frozen | deactivated
    nickname = Column(String(64), nullable=False, default="")
    avatar = Column(String(512), nullable=True)
    bio = Column(String(500), nullable=False, default="")
    phone = Column(String(32), nullable=True)
    country = Column(String(64), nullable=False, default="中国")
    kyc_status = Column(String(24), nullable=False, default="verified")
    fund_password_hash = Column(String(255), nullable=True)
    google_auth_enabled = Column(Boolean, nullable=False, default=False)
    anti_phishing_code = Column(String(64), nullable=True)
    fee_override = Column(JSON, nullable=False, default=dict)
    preferences = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    last_login_at = Column(DateTime(timezone=True), nullable=True)
    last_ip = Column(String(64), nullable=True)

    balances = relationship("Balance", back_populates="user", cascade="all, delete-orphan")


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    jti = Column(String(64), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class Currency(Base):
    __tablename__ = "currencies"

    code = Column(String(16), primary_key=True)
    name = Column(String(64), nullable=False)
    kind = Column(String(24), nullable=False, default="main")  # stable | main | layer1 | meme | defi
    color = Column(String(16), nullable=False, default="#fcd535")
    precision = Column(Integer, nullable=False, default=8)
    sort_order = Column(Integer, nullable=False, default=100)
    enabled = Column(Boolean, nullable=False, default=True)


class TradingPair(Base):
    __tablename__ = "trading_pairs"

    symbol = Column(String(32), primary_key=True)  # e.g. BTC-USDT
    base = Column(String(16), nullable=False, index=True)
    quote = Column(String(16), nullable=False, index=True)
    kind = Column(String(24), nullable=False, default="main")  # stable | main | layer1 | meme | defi
    price_precision = Column(Integer, nullable=False, default=2)
    qty_precision = Column(Integer, nullable=False, default=6)
    min_qty = Column(N, nullable=False, default=0.0001)
    min_notional = Column(N, nullable=False, default=1)
    taker_fee = Column(N, nullable=False, default=0.001)
    maker_fee = Column(N, nullable=False, default=0.0008)
    max_leverage = Column(Integer, nullable=False, default=10)
    spot_enabled = Column(Boolean, nullable=False, default=True)
    leverage_enabled = Column(Boolean, nullable=False, default=True)
    futures_enabled = Column(Boolean, nullable=False, default=True)
    enabled = Column(Boolean, nullable=False, default=True)
    sort_order = Column(Integer, nullable=False, default=100)
    # fallback seed price used only when every public market source is unavailable
    seed_price = Column(N, nullable=False, default=1)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class Balance(Base):
    __tablename__ = "balances"
    __table_args__ = (UniqueConstraint("user_id", "account_type", "currency", name="uq_balance"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    account_type = Column(String(16), nullable=False, default="spot")  # spot | futures | funding
    currency = Column(String(16), nullable=False)
    available = Column(N, nullable=False, default=0)
    frozen = Column(N, nullable=False, default=0)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="balances")


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        Index("ix_orders_user_status", "user_id", "status"),
        Index("ix_orders_status_symbol", "status", "symbol"),
    )

    id = Column(Integer, primary_key=True)
    order_no = Column(String(40), unique=True, nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    market_type = Column(String(16), nullable=False, default="spot")  # spot | leverage | futures
    side = Column(String(8), nullable=False)  # buy | sell
    order_type = Column(String(12), nullable=False, default="limit")  # market | limit
    price = Column(N, nullable=True)  # limit price; null for market orders
    qty = Column(N, nullable=False)
    filled_qty = Column(N, nullable=False, default=0)
    avg_price = Column(N, nullable=True)
    status = Column(String(16), nullable=False, default="open", index=True)
    fee = Column(N, nullable=False, default=0)
    fee_currency = Column(String(16), nullable=False, default="USDT")
    realized_pnl = Column(N, nullable=False, default=0)
    leverage = Column(Integer, nullable=False, default=1)
    margin_mode = Column(String(12), nullable=False, default="isolated")
    reduce_only = Column(Boolean, nullable=False, default=False)
    tp_price = Column(N, nullable=True)
    sl_price = Column(N, nullable=True)
    frozen_amount = Column(N, nullable=False, default=0)
    frozen_currency = Column(String(16), nullable=True)
    reject_reason = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)
    filled_at = Column(DateTime(timezone=True), nullable=True)


class Trade(Base):
    __tablename__ = "trades"
    __table_args__ = (Index("ix_trades_user_time", "user_id", "created_at"),)

    id = Column(Integer, primary_key=True)
    trade_no = Column(String(40), unique=True, nullable=False)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="SET NULL"), nullable=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    market_type = Column(String(16), nullable=False, default="spot")
    side = Column(String(8), nullable=False)
    price = Column(N, nullable=False)
    qty = Column(N, nullable=False)
    quote_qty = Column(N, nullable=False)
    fee = Column(N, nullable=False, default=0)
    fee_currency = Column(String(16), nullable=False, default="USDT")
    realized_pnl = Column(N, nullable=False, default=0)
    role = Column(String(12), nullable=False, default="taker")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)


class Position(Base):
    __tablename__ = "positions"
    __table_args__ = (
        Index("ix_positions_user_status", "user_id", "status"),
        Index("ix_positions_status", "status"),
    )

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    market_type = Column(String(16), nullable=False, default="futures")  # futures | leverage
    side = Column(String(8), nullable=False)  # long | short
    margin_mode = Column(String(12), nullable=False, default="isolated")
    leverage = Column(Integer, nullable=False, default=10)
    qty = Column(N, nullable=False, default=0)
    entry_price = Column(N, nullable=False)
    mark_price = Column(N, nullable=True)
    margin = Column(N, nullable=False, default=0)
    borrowed = Column(N, nullable=False, default=0)
    liq_price = Column(N, nullable=True)
    realized_pnl = Column(N, nullable=False, default=0)
    fee = Column(N, nullable=False, default=0)
    funding_fee = Column(N, nullable=False, default=0)
    tp_price = Column(N, nullable=True)
    sl_price = Column(N, nullable=True)
    status = Column(String(16), nullable=False, default="open")  # open | closed | liquidated
    close_reason = Column(String(64), nullable=True)
    opened_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    closed_at = Column(DateTime(timezone=True), nullable=True)
    last_funding_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class LedgerEntry(Base):
    __tablename__ = "ledger_entries"
    __table_args__ = (Index("ix_ledger_user_time", "user_id", "created_at"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    account_type = Column(String(16), nullable=False, default="spot")
    currency = Column(String(16), nullable=False)
    type = Column(String(32), nullable=False, index=True)
    amount = Column(N, nullable=False)
    balance_after = Column(N, nullable=False)
    ref_id = Column(String(64), nullable=True)
    note = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)


class Watchlist(Base):
    __tablename__ = "watchlists"
    __table_args__ = (UniqueConstraint("user_id", "symbol", name="uq_watchlist"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    symbol = Column(String(32), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class ApiKey(Base):
    __tablename__ = "api_keys"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    label = Column(String(64), nullable=False)
    api_key = Column(String(64), unique=True, nullable=False)
    secret_hash = Column(String(255), nullable=False)
    secret_preview = Column(String(16), nullable=False)
    permissions = Column(JSON, nullable=False, default=list)  # ["read", "trade"]
    ip_whitelist = Column(String(255), nullable=False, default="")
    enabled = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    last_used_at = Column(DateTime(timezone=True), nullable=True)


class WithdrawalAddress(Base):
    __tablename__ = "withdrawal_addresses"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    currency = Column(String(16), nullable=False)
    network = Column(String(32), nullable=False, default="TRC20")
    address = Column(String(255), nullable=False)
    label = Column(String(64), nullable=False, default="")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class LoginHistory(Base):
    __tablename__ = "login_history"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    device = Column(String(64), nullable=False, default="Web")
    browser = Column(String(64), nullable=False, default="Browser")
    ip = Column(String(64), nullable=False, default="127.0.0.1")
    location = Column(String(64), nullable=False, default="本地网络")
    user_agent = Column(String(512), nullable=False, default="")
    success = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)


class KlineCache(Base):
    __tablename__ = "kline_cache"
    __table_args__ = (
        UniqueConstraint("symbol", "interval", "open_time", name="uq_kline"),
        Index("ix_kline_lookup", "symbol", "interval", "open_time"),
    )

    id = Column(BigInteger, primary_key=True)
    symbol = Column(String(32), nullable=False)
    interval = Column(String(8), nullable=False)
    open_time = Column(BigInteger, nullable=False)  # milliseconds
    open = Column(N, nullable=False)
    high = Column(N, nullable=False)
    low = Column(N, nullable=False)
    close = Column(N, nullable=False)
    volume = Column(N, nullable=False)


class MarketSnapshot(Base):
    __tablename__ = "market_snapshots"

    symbol = Column(String(32), primary_key=True)
    payload = Column(JSON, nullable=False)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class SystemConfig(Base):
    __tablename__ = "system_configs"

    key = Column(String(64), primary_key=True)
    value = Column(JSON, nullable=False)
    description = Column(String(255), nullable=False, default="")
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class AdminLog(Base):
    __tablename__ = "admin_logs"

    id = Column(Integer, primary_key=True)
    admin_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    admin_name = Column(String(64), nullable=False, default="")
    action = Column(String(64), nullable=False, index=True)
    target_type = Column(String(32), nullable=True)
    target_id = Column(String(64), nullable=True)
    detail = Column(JSON, nullable=False, default=dict)
    ip = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)


class ResetLog(Base):
    __tablename__ = "reset_logs"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    admin_id = Column(Integer, nullable=True)
    operator = Column(String(64), nullable=False, default="self")
    reason = Column(String(255), nullable=False, default="用户自助重置账户")
    snapshot = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)


class LiquidationLog(Base):
    __tablename__ = "liquidation_logs"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    position_id = Column(Integer, nullable=True)
    symbol = Column(String(32), nullable=False)
    market_type = Column(String(16), nullable=False)
    side = Column(String(8), nullable=False)
    qty = Column(N, nullable=False)
    price = Column(N, nullable=False)
    margin = Column(N, nullable=False)
    loss = Column(N, nullable=False, default=0)
    reason = Column(String(255), nullable=False, default="标记价格触发强平线")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
