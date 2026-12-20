"""Application configuration loaded from environment variables."""
import os
from decimal import Decimal


def _bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).lower() in ("1", "true", "yes", "on")


class Settings:
    APP_NAME = "VirtualGold Exchange"
    ENV = os.getenv("APP_ENV", "production")
    DATABASE_URL = os.getenv(
        "DATABASE_URL", "postgresql+psycopg2://virtualgold:virtualgold@db:5432/virtualgold"
    )
    JWT_SECRET = os.getenv("JWT_SECRET", "change-me-in-production-virtualgold-secret")
    JWT_ALGORITHM = "HS256"
    ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "120"))
    REFRESH_TOKEN_DAYS = int(os.getenv("REFRESH_TOKEN_DAYS", "7"))

    ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@virtualgold.io")
    ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
    ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Admin@123456")

    INITIAL_CAPITAL = Decimal(os.getenv("INITIAL_CAPITAL", "100000"))
    TAKER_FEE = Decimal(os.getenv("TAKER_FEE", "0.001"))
    MAKER_FEE = Decimal(os.getenv("MAKER_FEE", "0.0008"))
    FUTURES_TAKER_FEE = Decimal(os.getenv("FUTURES_TAKER_FEE", "0.0005"))
    FUTURES_MAKER_FEE = Decimal(os.getenv("FUTURES_MAKER_FEE", "0.0002"))
    MAINTENANCE_MARGIN_RATE = Decimal(os.getenv("MAINTENANCE_MARGIN_RATE", "0.005"))
    MAX_LEVERAGE = int(os.getenv("MAX_LEVERAGE", "20"))
    MAX_LEVERAGE_SPOT = int(os.getenv("MAX_LEVERAGE_SPOT", "10"))
    MAX_ORDER_NOTIONAL = Decimal(os.getenv("MAX_ORDER_NOTIONAL", "5000000"))
    MAX_ORDER_QTY = Decimal(os.getenv("MAX_ORDER_QTY", "1000000000000"))
    FUNDING_INTERVAL_HOURS = int(os.getenv("FUNDING_INTERVAL_HOURS", "8"))
    ALLOW_VIRTUAL_DEPOSIT = _bool("ALLOW_VIRTUAL_DEPOSIT", True)

    MARKET_SOURCE = os.getenv("MARKET_SOURCE", "okx")
    MARKET_POLL_SECONDS = float(os.getenv("MARKET_POLL_SECONDS", "2"))
    MARKET_TIMEOUT_SECONDS = float(os.getenv("MARKET_TIMEOUT_SECONDS", "6"))
    ENABLE_SCHEDULER = _bool("ENABLE_SCHEDULER", True)

    CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
    RATE_LIMIT_PER_MINUTE = int(os.getenv("RATE_LIMIT_PER_MINUTE", "240"))
    LOGIN_RATE_LIMIT_PER_MINUTE = int(os.getenv("LOGIN_RATE_LIMIT_PER_MINUTE", "30"))


settings = Settings()
