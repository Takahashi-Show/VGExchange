"""Authentication: register, login, refresh token rotation and logout."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import client_ip, get_current_user, rate_limit
from ..models import LoginHistory, RefreshToken, User
from ..schemas import TokenResponse
from ..security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from ..seed import grant_initial_capital, new_user_preferences
from ..serializers import user_dict

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _auth_limit(request: Request) -> None:
    rate_limit(request, "auth", 20)


class RegisterIn(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=20)
    password: str = Field(min_length=8, max_length=64)
    nickname: Optional[str] = Field(default=None, max_length=32)

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: str) -> str:
        if not re.fullmatch(r"[A-Za-z0-9_]{3,20}", v):
            raise ValueError("用户名仅支持 3-20 位字母、数字和下划线")
        return v.lower()

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
            raise ValueError("密码需至少 8 位，并同时包含字母和数字")
        return v


class LoginIn(BaseModel):
    identifier: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class RefreshIn(BaseModel):
    refresh_token: str


class LogoutIn(BaseModel):
    refresh_token: Optional[str] = None


def _ua_info(request: Request) -> tuple[str, str]:
    ua = request.headers.get("user-agent", "")[:500]
    browser = "Browser"
    for name in ("Edg", "Chrome", "Firefox", "Safari"):
        if name in ua:
            browser = {"Edg": "Edge"}.get(name, name)
            break
    device = "Desktop Web"
    if "iPhone" in ua or "Android" in ua:
        device = "Mobile Web"
    elif "iPad" in ua:
        device = "Tablet Web"
    return device, browser


def _issue_tokens(db: Session, user: User, request: Request) -> TokenResponse:
    access = create_access_token(user.id, user.role)
    refresh, jti, expires = create_refresh_token(user.id, user.role)
    db.add(RefreshToken(jti=jti, user_id=user.id, expires_at=expires))
    db.flush()
    return TokenResponse(
        access_token=access,
        refresh_token=refresh,
        expires_in=settings.ACCESS_TOKEN_MINUTES * 60,
        user=user_dict(user, admin=(user.role == "admin")),
    )


def _record_login(db: Session, user: User, request: Request, success: bool) -> None:
    device, browser = _ua_info(request)
    ip = client_ip(request)
    db.add(LoginHistory(
        user_id=user.id, device=device, browser=browser, ip=ip,
        location="本地网络" if ip.startswith(("127.", "172.", "192.168.", "10.")) else "互联网接入",
        user_agent=request.headers.get("user-agent", "")[:500], success=success,
    ))


@router.post("/register", response_model=TokenResponse)
def register(payload: RegisterIn, request: Request, db: Session = Depends(get_db), _: None = Depends(_auth_limit)):
    email = payload.email.lower().strip()
    username = payload.username.lower().strip()
    exists = db.scalars(select(User).where(or_(User.email == email, User.username == username))).first()
    if exists:
        raise HTTPException(status_code=409, detail="该邮箱或用户名已被注册")
    user = User(
        email=email,
        username=username,
        password_hash=hash_password(payload.password),
        nickname=(payload.nickname or username)[:32],
        role="user",
        status="active",
        kyc_status="verified",
        preferences=new_user_preferences(),
        fee_override={},
    )
    db.add(user)
    db.flush()
    grant_initial_capital(db, user)
    user.last_login_at = datetime.now(timezone.utc)
    user.last_ip = client_ip(request)
    _record_login(db, user, request, True)
    tokens = _issue_tokens(db, user, request)
    db.commit()
    return tokens


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginIn, request: Request, db: Session = Depends(get_db)):
    rate_limit(request, "login", settings.LOGIN_RATE_LIMIT_PER_MINUTE)
    ident = payload.identifier.strip().lower()
    user = db.scalars(select(User).where(or_(User.email == ident, User.username == ident))).first()
    if not user or not verify_password(payload.password, user.password_hash):
        if user:
            _record_login(db, user, request, False)
            db.commit()
        raise HTTPException(status_code=401, detail="账号或密码错误")
    if user.status == "deactivated":
        raise HTTPException(status_code=403, detail="该账户已注销")
    if user.status == "frozen":
        raise HTTPException(status_code=403, detail="账户已被冻结，请联系管理员")
    user.last_login_at = datetime.now(timezone.utc)
    user.last_ip = client_ip(request)
    _record_login(db, user, request, True)
    tokens = _issue_tokens(db, user, request)
    db.commit()
    return tokens


@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshIn, request: Request, db: Session = Depends(get_db)):
    data = decode_token(payload.refresh_token)
    if data.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="INVALID_TOKEN")
    jti = data.get("jti", "")
    row = db.get(RefreshToken, jti)
    if not row or row.revoked or row.expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="REFRESH_EXPIRED")
    user = db.get(User, row.user_id)
    if not user or user.status != "active":
        raise HTTPException(status_code=401, detail="USER_UNAVAILABLE")
    row.revoked = True  # rotation: a refresh token can only be used once
    tokens = _issue_tokens(db, user, request)
    db.commit()
    return tokens


@router.post("/logout")
def logout(payload: LogoutIn, db: Session = Depends(get_db)):
    if payload.refresh_token:
        try:
            data = decode_token(payload.refresh_token)
            if data.get("type") == "refresh":
                row = db.get(RefreshToken, data.get("jti", ""))
                if row:
                    row.revoked = True
                    db.commit()
        except HTTPException:
            pass
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return user_dict(user, admin=(user.role == "admin"))
