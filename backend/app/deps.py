"""Shared FastAPI dependencies for authentication and authorisation."""
from typing import Optional

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import get_db
from .models import User
from .security import decode_token, limiter
from .config import settings

bearer = HTTPBearer(auto_error=False)


def _user_from_token(credentials: Optional[HTTPAuthorizationCredentials], db: Session) -> Optional[User]:
    if not credentials:
        return None
    payload = decode_token(credentials.credentials)
    if payload.get("type") != "access":
        raise HTTPException(status_code=401, detail="INVALID_TOKEN")
    user = db.get(User, int(payload["sub"]))
    if not user:
        raise HTTPException(status_code=401, detail="USER_NOT_FOUND")
    if user.status == "deactivated":
        raise HTTPException(status_code=403, detail="账户已注销")
    return user


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    user = _user_from_token(credentials, db)
    if not user:
        raise HTTPException(status_code=401, detail="请先登录")
    return user


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not credentials:
        return None
    try:
        return _user_from_token(credentials, db)
    except HTTPException:
        return None


def require_trader(user: User = Depends(get_current_user)) -> User:
    if user.status == "frozen":
        raise HTTPException(status_code=403, detail="账户已被冻结，请联系管理员")
    return user


def get_current_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    if user.status == "frozen":
        raise HTTPException(status_code=403, detail="管理员账户已被冻结")
    return user


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    if request.headers.get("x-real-ip"):
        return request.headers["x-real-ip"]
    return request.client.host if request.client else "127.0.0.1"


def rate_limit(request: Request, bucket: str = "api", limit: Optional[int] = None) -> None:
    ip = client_ip(request)
    limiter.check(f"{bucket}:{ip}", limit or settings.RATE_LIMIT_PER_MINUTE)
