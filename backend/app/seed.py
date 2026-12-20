"""Seed data: currencies, trading pairs, system config, default admin and demo accounts."""
from __future__ import annotations

import logging
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .models import Balance, Currency, LedgerEntry, SystemConfig, TradingPair, User, Watchlist
from .security import hash_password

logger = logging.getLogger("virtualgold.seed")

DEFAULT_PREFERENCES = {
    "theme": "dark",
    "language": "zh-CN",
    "quote_currency": "USDT",
    "kline_color": "green_up",
    "order_confirm": True,
    "default_leverage": 10,
    "default_order_type": "limit",
    "density": "comfortable",
    "notifications": {
        "price_alert": True,
        "order_fill": True,
        "liquidation": True,
        "funding": True,
        "announcement": True,
        "channels": {"email": True, "inapp": True},
    },
}

CURRENCIES = [
    ("USDT", "Tether", "stable", "#26A17B", 2, 1),
    ("USDC", "USD Coin", "stable", "#2775CA", 2, 2),
    ("BTC", "Bitcoin", "main", "#F7931A", 8, 3),
    ("ETH", "Ethereum", "main", "#627EEA", 8, 4),
    ("BNB", "BNB", "main", "#F3BA2F", 8, 5),
    ("TRX", "TRON", "main", "#EF0027", 6, 6),
    ("SOL", "Solana", "layer1", "#9945FF", 8, 7),
    ("XRP", "XRP", "main", "#5B8DEF", 6, 8),
    ("ADA", "Cardano", "layer1", "#2A6FDB", 6, 9),
    ("DOGE", "Dogecoin", "main", "#C2A633", 6, 10),
    ("SHIB", "Shiba Inu", "meme", "#FFA409", 0, 11),
    ("PEPE", "Pepe", "meme", "#3D8130", 0, 12),
    ("WIF", "dogwifhat", "meme", "#C68B59", 4, 13),
    ("BONK", "Bonk", "meme", "#F5A623", 0, 14),
    ("AVAX", "Avalanche", "layer1", "#E84142", 6, 15),
    ("LINK", "Chainlink", "defi", "#2A5ADA", 6, 16),
    ("LTC", "Litecoin", "main", "#8E9297", 6, 17),
    ("SUI", "Sui", "layer1", "#4DA2FF", 6, 18),
    ("DOT", "Polkadot", "layer1", "#E6007A", 6, 19),
    ("NEAR", "NEAR Protocol", "layer1", "#7B8FA3", 6, 20),
    ("ARB", "Arbitrum", "layer1", "#28A0F0", 6, 21),
    ("OP", "Optimism", "layer1", "#FF0420", 6, 22),
    ("FIL", "Filecoin", "defi", "#0090FF", 6, 23),
    ("UNI", "Uniswap", "defi", "#FF007A", 6, 24),
    ("APT", "Aptos", "layer1", "#8B93A7", 6, 25),
    ("ATOM", "Cosmos", "layer1", "#6F7CBA", 6, 26),
    ("INJ", "Injective", "defi", "#00A3FF", 6, 27),
    ("WLD", "Worldcoin", "layer1", "#4C82FB", 6, 28),
    ("TRUMP", "OFFICIAL TRUMP", "meme", "#C9A227", 4, 29),
    ("FLOKI", "Floki", "meme", "#F5A623", 0, 30),
    ("BOME", "BOOK OF MEME", "meme", "#6B4EFF", 0, 31),
]

# symbol, kind, price_precision, qty_precision, min_qty, seed_price, max_leverage, futures
PAIRS = [
    ("BTC-USDT", "main", 1, 5, "0.00010", "46650", 20, True),
    ("ETH-USDT", "main", 2, 4, "0.0010", "1550", 20, True),
    ("BNB-USDT", "main", 2, 3, "0.010", "300", 20, True),
    ("TRX-USDT", "main", 5, 1, "10", "0.12", 10, True),
    ("SOL-USDT", "layer1", 3, 3, "0.010", "70", 20, True),
    ("XRP-USDT", "main", 4, 1, "10", "0.52", 10, True),
    ("ADA-USDT", "layer1", 5, 1, "10", "0.25", 10, True),
    ("DOGE-USDT", "main", 5, 1, "10", "0.08", 10, True),
    ("SHIB-USDT", "meme", 8, 0, "100000", "0.00000325", 10, True),
    ("PEPE-USDT", "meme", 10, 0, "1000000", "0.0000041", 10, True),
    ("WIF-USDT", "meme", 5, 2, "0.10", "0.117", 10, True),
    ("BONK-USDT", "meme", 10, 0, "100000", "0.00000204", 10, True),
    ("AVAX-USDT", "layer1", 3, 3, "0.010", "12", 15, True),
    ("LINK-USDT", "defi", 3, 3, "0.10", "9", 15, True),
    ("LTC-USDT", "main", 2, 4, "0.0010", "55", 10, True),
    ("SUI-USDT", "layer1", 4, 2, "0.10", "1.2", 15, True),
    ("DOT-USDT", "layer1", 3, 3, "0.10", "3", 10, True),
    ("NEAR-USDT", "layer1", 3, 2, "0.10", "1.5", 10, True),
    ("ARB-USDT", "layer1", 4, 2, "0.10", "0.3", 10, True),
    ("OP-USDT", "layer1", 4, 2, "0.10", "0.6", 10, True),
    ("FIL-USDT", "defi", 3, 3, "0.010", "2.2", 10, True),
    ("UNI-USDT", "defi", 3, 3, "0.010", "4.5", 10, True),
    ("APT-USDT", "layer1", 3, 3, "0.010", "5", 10, True),
    ("ATOM-USDT", "layer1", 3, 3, "0.010", "3", 10, True),
    ("INJ-USDT", "defi", 3, 3, "0.010", "5", 10, True),
    ("WLD-USDT", "layer1", 4, 2, "0.10", "1", 10, True),
    ("TRUMP-USDT", "meme", 3, 2, "0.01", "8", 10, True),
    ("FLOKI-USDT", "meme", 8, 0, "100000", "0.00005", 10, True),
    ("BOME-USDT", "meme", 5, 0, "100", "0.001", 10, True),
    ("USDC-USDT", "stable", 4, 2, "1", "1.0005", 1, False),
    ("BTC-USDC", "main", 1, 5, "0.00010", "46640", 10, False),
    ("ETH-USDC", "main", 2, 4, "0.0010", "1550", 10, False),
]

SYSTEM_CONFIGS = [
    ("taker_fee", str(settings.TAKER_FEE), "现货/杠杆吃单手续费率"),
    ("maker_fee", str(settings.MAKER_FEE), "现货/杠杆挂单手续费率"),
    ("futures_taker_fee", str(settings.FUTURES_TAKER_FEE), "永续合约吃单手续费率"),
    ("futures_maker_fee", str(settings.FUTURES_MAKER_FEE), "永续合约挂单手续费率"),
    ("maintenance_margin_rate", str(settings.MAINTENANCE_MARGIN_RATE), "维持保证金率"),
    ("initial_capital", str(settings.INITIAL_CAPITAL), "新用户初始虚拟本金 (USDT)"),
    ("max_leverage", settings.MAX_LEVERAGE, "合约最大杠杆倍数"),
    ("max_leverage_spot", settings.MAX_LEVERAGE_SPOT, "杠杆最大倍数"),
    ("funding_interval_hours", settings.FUNDING_INTERVAL_HOURS, "资金费结算周期 (小时)"),
    ("max_order_notional", str(settings.MAX_ORDER_NOTIONAL), "单笔最大下单名义价值 (USDT)"),
    ("allow_virtual_deposit", settings.ALLOW_VIRTUAL_DEPOSIT, "是否允许模拟充值"),
    ("market_source", settings.MARKET_SOURCE, "行情主数据源 (okx / binance)"),
    ("site_announcement", "VirtualGold 模拟交易大赛进行中：零风险体验专业级合约与杠杆交易。", "站内公告"),
]


def new_user_preferences() -> dict:
    import copy

    return copy.deepcopy(DEFAULT_PREFERENCES)


def grant_initial_capital(db: Session, user: User, amount: Decimal | None = None, note: str = "新用户注册赠送虚拟初始本金") -> None:
    amount = Decimal(str(amount if amount is not None else settings.INITIAL_CAPITAL))
    bal = db.scalars(select(Balance).where(Balance.user_id == user.id, Balance.account_type == "spot", Balance.currency == "USDT")).first()
    if bal is None:
        bal = Balance(user_id=user.id, account_type="spot", currency="USDT", available=amount, frozen=Decimal("0"))
        db.add(bal)
    else:
        bal.available = Decimal(str(bal.available)) + amount
    db.add(LedgerEntry(
        user_id=user.id, account_type="spot", currency="USDT", type="initial_bonus",
        amount=amount, balance_after=Decimal(str(bal.available)), note=note,
    ))


def seed_all(db: Session) -> None:
    for code, name, kind, color, precision, order in CURRENCIES:
        if not db.get(Currency, code):
            db.add(Currency(code=code, name=name, kind=kind, color=color, precision=precision, sort_order=order))

    for idx, (symbol, kind, pp, qp, min_qty, seed_price, max_lev, futures) in enumerate(PAIRS, start=1):
        base, quote = symbol.split("-")
        existing = db.get(TradingPair, symbol)
        if not existing:
            stable = kind == "stable"
            db.add(TradingPair(
                symbol=symbol, base=base, quote=quote, kind=kind,
                price_precision=pp, qty_precision=qp, min_qty=Decimal(min_qty), min_notional=Decimal("1"),
                taker_fee=settings.TAKER_FEE, maker_fee=settings.MAKER_FEE, max_leverage=max_lev,
                spot_enabled=True, leverage_enabled=(not stable), futures_enabled=futures,
                enabled=True, seed_price=Decimal(seed_price), sort_order=idx,
            ))
        elif existing.sort_order != idx and existing.sort_order == len(symbol):
            existing.sort_order = idx

    for key, value, desc in SYSTEM_CONFIGS:
        if not db.get(SystemConfig, key):
            db.add(SystemConfig(key=key, value=value, description=desc))

    # default administrator
    admin = db.scalars(select(User).where(User.email == settings.ADMIN_EMAIL)).first()
    if not admin:
        admin = User(
            email=settings.ADMIN_EMAIL,
            username=settings.ADMIN_USERNAME,
            password_hash=hash_password(settings.ADMIN_PASSWORD),
            role="admin",
            nickname="平台管理员",
            kyc_status="verified",
            bio="VirtualGold Exchange 系统管理员",
            preferences=new_user_preferences(),
            fee_override={},
        )
        db.add(admin)
        db.flush()
        grant_initial_capital(db, admin, note="管理员初始虚拟本金")
        logger.info("Seeded default admin: %s", settings.ADMIN_EMAIL)

    # demo paper-trading account for quick evaluation
    demo = db.scalars(select(User).where(User.email == "demo@virtualgold.io")).first()
    if not demo:
        demo = User(
            email="demo@virtualgold.io",
            username="demo",
            password_hash=hash_password("Demo@123456"),
            role="user",
            nickname="纸交易员",
            kyc_status="verified",
            bio="喜欢研究 K 线与资金费的模拟交易玩家",
            preferences=new_user_preferences(),
            fee_override={},
        )
        db.add(demo)
        db.flush()
        grant_initial_capital(db, demo)
        for sym in ["BTC-USDT", "ETH-USDT", "SOL-USDT", "DOGE-USDT", "PEPE-USDT", "USDC-USDT"]:
            db.add(Watchlist(user_id=demo.id, symbol=sym))
    db.commit()
