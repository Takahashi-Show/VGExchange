"""User settings: profile, security, preferences, API keys, devices, export and deactivation."""
from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import client_ip, get_current_user
from ..models import (
    ApiKey,
    Balance,
    LedgerEntry,
    LoginHistory,
    Order,
    Position,
    RefreshToken,
    Trade,
    User,
    Watchlist,
    WithdrawalAddress,
)
from ..security import hash_password, verify_password
from ..serializers import (
    address_dict,
    api_key_dict,
    ledger_dict,
    login_dict,
    order_dict,
    position_dict,
    trade_dict,
    user_dict,
)
from ..services import trading
from ..services.trading import TradeError

router = APIRouter(prefix="/api/v1/settings", tags=["settings"])


class ProfileIn(BaseModel):
    nickname: Optional[str] = Field(default=None, max_length=32)
    bio: Optional[str] = Field(default=None, max_length=300)
    phone: Optional[str] = Field(default=None, max_length=24)
    country: Optional[str] = Field(default=None, max_length=32)
    avatar: Optional[str] = Field(default=None, max_length=500)


class PasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=64)


class PreferencesIn(BaseModel):
    preferences: dict[str, Any]


class FundPasswordIn(BaseModel):
    password: str = Field(min_length=6, max_length=32)


class ToggleIn(BaseModel):
    enabled: bool


class AntiPhishingIn(BaseModel):
    code: str = Field(max_length=32)


class ApiKeyIn(BaseModel):
    label: str = Field(min_length=1, max_length=40)
    permissions: list[str] = ["read"]
    ip_whitelist: str = ""


class ApiKeyUpdate(BaseModel):
    label: Optional[str] = None
    permissions: Optional[list[str]] = None
    ip_whitelist: Optional[str] = None
    enabled: Optional[bool] = None


class AddressIn(BaseModel):
    currency: str = Field(min_length=2, max_length=10)
    network: str = Field(default="TRC20", max_length=24)
    address: str = Field(min_length=8, max_length=128)
    label: str = Field(default="", max_length=32)


class DeactivateIn(BaseModel):
    password: str
    confirm: str = ""


def _validate_preferences(prefs: dict, current: dict) -> dict:
    merged = dict(current or {})
    if "theme" in prefs and prefs["theme"] in ("dark", "light", "system"):
        merged["theme"] = prefs["theme"]
    if "language" in prefs and prefs["language"] in ("zh-CN", "en-US"):
        merged["language"] = prefs["language"]
    if "quote_currency" in prefs and prefs["quote_currency"] in ("USDT", "USD", "CNY"):
        merged["quote_currency"] = prefs["quote_currency"]
    if "kline_color" in prefs and prefs["kline_color"] in ("green_up", "red_up"):
        merged["kline_color"] = prefs["kline_color"]
    if "order_confirm" in prefs:
        merged["order_confirm"] = bool(prefs["order_confirm"])
    if "default_leverage" in prefs:
        try:
            merged["default_leverage"] = max(1, min(20, int(prefs["default_leverage"])))
        except (TypeError, ValueError):
            pass
    if "default_order_type" in prefs and prefs["default_order_type"] in ("limit", "market"):
        merged["default_order_type"] = prefs["default_order_type"]
    if "density" in prefs and prefs["density"] in ("comfortable", "compact"):
        merged["density"] = prefs["density"]
    if "notifications" in prefs and isinstance(prefs["notifications"], dict):
        notif = dict(merged.get("notifications") or {})
        for k in ("price_alert", "order_fill", "liquidation", "funding", "announcement"):
            if k in prefs["notifications"]:
                notif[k] = bool(prefs["notifications"][k])
        if isinstance(prefs["notifications"].get("channels"), dict):
            ch = dict(notif.get("channels") or {})
            for k in ("email", "inapp"):
                if k in prefs["notifications"]["channels"]:
                    ch[k] = bool(prefs["notifications"]["channels"][k])
            notif["channels"] = ch
        merged["notifications"] = notif
    return merged


@router.put("/profile")
def update_profile(payload: ProfileIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        if v is not None:
            setattr(user, k, v.strip() if isinstance(v, str) else v)
    db.commit()
    db.refresh(user)
    return {"message": "个人资料已保存", "user": user_dict(user, admin=(user.role == "admin"))}


@router.post("/password")
def change_password(payload: PasswordIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="当前密码不正确")
    if not any(c.isalpha() for c in payload.new_password) or not any(c.isdigit() for c in payload.new_password):
        raise HTTPException(status_code=400, detail="新密码需同时包含字母和数字")
    if payload.new_password == payload.current_password:
        raise HTTPException(status_code=400, detail="新密码不能与当前密码相同")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"message": "登录密码修改成功"}


@router.put("/preferences")
def update_preferences(payload: PreferencesIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.preferences = _validate_preferences(payload.preferences, user.preferences or {})
    db.commit()
    db.refresh(user)
    return {"message": "偏好设置已更新", "preferences": user.preferences, "user": user_dict(user, admin=(user.role == "admin"))}


@router.post("/fund-password")
def set_fund_password(payload: FundPasswordIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not any(c.isalpha() for c in payload.password) or not any(c.isdigit() for c in payload.password):
        raise HTTPException(status_code=400, detail="资金密码需同时包含字母和数字")
    user.fund_password_hash = hash_password(payload.password)
    db.commit()
    return {"message": "资金密码设置成功", "has_fund_password": True}


@router.post("/google-auth")
def toggle_google_auth(payload: ToggleIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.google_auth_enabled = payload.enabled
    db.commit()
    return {"message": "谷歌验证已开启" if payload.enabled else "谷歌验证已关闭", "google_auth_enabled": payload.enabled}


@router.put("/anti-phishing")
def set_anti_phishing(payload: AntiPhishingIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user.anti_phishing_code = payload.code.strip() or None
    db.commit()
    return {"message": "防钓鱼码已更新", "anti_phishing_code": user.anti_phishing_code}


@router.get("/devices")
def devices(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(LoginHistory).where(LoginHistory.user_id == user.id).order_by(LoginHistory.created_at.desc()).limit(100)).all()
    seen: dict[str, dict] = {}
    for h in rows:
        key = f"{h.device}|{h.browser}|{h.ip}"
        if key not in seen:
            seen[key] = {
                "id": h.id, "device": h.device, "browser": h.browser, "ip": h.ip, "location": h.location,
                "last_active": h.created_at.isoformat() if h.created_at else None, "sessions": 1,
                "current": len(seen) == 0,
            }
        else:
            seen[key]["sessions"] += 1
    return {"devices": list(seen.values())}


@router.delete("/devices/{device_id}")
def remove_device(device_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    target = db.get(LoginHistory, device_id)
    if not target or target.user_id != user.id:
        raise HTTPException(status_code=404, detail="设备记录不存在")
    db.execute(delete(LoginHistory).where(LoginHistory.user_id == user.id, LoginHistory.device == target.device, LoginHistory.browser == target.browser, LoginHistory.ip == target.ip))
    db.commit()
    return {"message": "已移除该设备的登录记录"}


@router.get("/login-history")
def login_history(limit: int = Query(30, ge=1, le=100), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(LoginHistory).where(LoginHistory.user_id == user.id).order_by(LoginHistory.created_at.desc()).limit(limit)).all()
    return {"history": [login_dict(h) for h in rows]}


@router.get("/withdrawal-addresses")
def list_addresses(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(WithdrawalAddress).where(WithdrawalAddress.user_id == user.id).order_by(WithdrawalAddress.created_at.desc())).all()
    return {"addresses": [address_dict(a) for a in rows]}


@router.post("/withdrawal-addresses")
def add_address(payload: AddressIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = WithdrawalAddress(
        user_id=user.id, currency=payload.currency.upper(), network=payload.network.upper(),
        address=payload.address.strip(), label=payload.label.strip(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"message": "提现地址已添加至白名单", "address": address_dict(row)}


@router.delete("/withdrawal-addresses/{address_id}")
def delete_address(address_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(WithdrawalAddress, address_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="地址不存在")
    db.delete(row)
    db.commit()
    return {"message": "提现地址已移除"}


@router.get("/api-keys")
def list_api_keys(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(ApiKey).where(ApiKey.user_id == user.id).order_by(ApiKey.created_at.desc())).all()
    return {"api_keys": [api_key_dict(k) for k in rows]}


@router.post("/api-keys")
def create_api_key(payload: ApiKeyIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    perms = [p for p in payload.permissions if p in ("read", "trade")]
    if not perms:
        raise HTTPException(status_code=400, detail="请至少选择一项权限")
    count = len(db.scalars(select(ApiKey.id).where(ApiKey.user_id == user.id)).all())
    if count >= 10:
        raise HTTPException(status_code=400, detail="最多创建 10 个 API Key")
    api_key = "vg_" + secrets.token_hex(12)
    secret = "sk_" + secrets.token_hex(20)
    row = ApiKey(
        user_id=user.id, label=payload.label.strip(), api_key=api_key,
        secret_hash=hash_password(secret), secret_preview=secret[:7] + "••••" + secret[-4:],
        permissions=perms, ip_whitelist=payload.ip_whitelist.strip(), enabled=True,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    data = api_key_dict(row)
    data["secret"] = secret  # shown only once
    return {"message": "API Key 创建成功，请妥善保存 Secret（仅展示一次）", "api_key": data}


@router.patch("/api-keys/{key_id}")
def update_api_key(key_id: int, payload: ApiKeyUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(ApiKey, key_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="API Key 不存在")
    if payload.label is not None:
        row.label = payload.label.strip()[:40]
    if payload.permissions is not None:
        perms = [p for p in payload.permissions if p in ("read", "trade")]
        if not perms:
            raise HTTPException(status_code=400, detail="请至少选择一项权限")
        row.permissions = perms
    if payload.ip_whitelist is not None:
        row.ip_whitelist = payload.ip_whitelist.strip()
    if payload.enabled is not None:
        row.enabled = payload.enabled
    db.commit()
    return {"message": "API Key 已更新", "api_key": api_key_dict(row)}


@router.delete("/api-keys/{key_id}")
def delete_api_key(key_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(ApiKey, key_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="API Key 不存在")
    db.delete(row)
    db.commit()
    return {"message": "API Key 已删除"}


@router.get("/export")
def export_data(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    balances = db.scalars(select(Balance).where(Balance.user_id == user.id)).all()
    orders = db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc()).limit(1000)).all()
    trades = db.scalars(select(Trade).where(Trade.user_id == user.id).order_by(Trade.created_at.desc()).limit(1000)).all()
    positions = db.scalars(select(Position).where(Position.user_id == user.id).order_by(Position.opened_at.desc()).limit(500)).all()
    ledger = db.scalars(select(LedgerEntry).where(LedgerEntry.user_id == user.id).order_by(LedgerEntry.created_at.desc()).limit(2000)).all()
    payload = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "user": user_dict(user),
        "overview": trading.get_overview(db, user),
        "balances": [{"account_type": b.account_type, "currency": b.currency, "available": float(b.available), "frozen": float(b.frozen)} for b in balances],
        "positions": [position_dict(p) for p in positions],
        "orders": [order_dict(o) for o in orders],
        "trades": [trade_dict(t) for t in trades],
        "ledger": [ledger_dict(e) for e in ledger],
        "watchlist": [w.symbol for w in db.scalars(select(Watchlist).where(Watchlist.user_id == user.id)).all()],
    }
    resp = JSONResponse(payload)
    resp.headers["Content-Disposition"] = 'attachment; filename="virtualgold-account-export.json"'
    return resp


@router.post("/deactivate")
def deactivate(payload: DeactivateIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == "admin":
        raise HTTPException(status_code=400, detail="管理员账户不可注销")
    if payload.confirm.strip().upper() not in ("DEACTIVATE", "确认注销"):
        raise HTTPException(status_code=400, detail="请输入 DEACTIVATE 确认注销账户")
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=400, detail="密码不正确")
    user.status = "deactivated"
    db.execute(delete(RefreshToken).where(RefreshToken.user_id == user.id))
    db.commit()
    return {"message": "账户已注销（模拟），感谢您的使用"}
