"""Pydantic response / request schemas shared across routers."""
from typing import Any, Optional

from pydantic import BaseModel, Field


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: dict[str, Any]


class TransferIn(BaseModel):
    from_account: str
    to_account: str
    currency: str = "USDT"
    amount: float = Field(gt=0)


class DepositIn(BaseModel):
    currency: str = "USDT"
    amount: float = Field(gt=0)
    network: Optional[str] = "TRC20"


class ResetIn(BaseModel):
    confirm: str = ""
    reason: Optional[str] = None


class OrderIn(BaseModel):
    symbol: str
    market_type: str = "spot"
    side: str
    order_type: str = "limit"
    qty: Optional[float] = None
    price: Optional[float] = None
    leverage: int = 1
    margin_mode: str = "isolated"
    reduce_only: bool = False
    tp_price: Optional[float] = None
    sl_price: Optional[float] = None


class ClosePositionIn(BaseModel):
    qty: Optional[float] = None


class MarginAddIn(BaseModel):
    amount: float = Field(gt=0)


class TpSlIn(BaseModel):
    tp_price: Optional[float] = None
    sl_price: Optional[float] = None
