"""FastAPI application entrypoint for VirtualGold Exchange."""
from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import settings
from .routers import account, admin, auth, market as market_router, settings as settings_router, trade
from .services.market import market
from .services.scheduler import scheduler
from .startup import init_database
from . import ws

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("virtualgold.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting %s (env=%s)", settings.APP_NAME, settings.ENV)
    init_database()
    market.start()
    if settings.ENABLE_SCHEDULER:
        scheduler.start()
    logger.info("VirtualGold Exchange backend is ready")
    yield
    scheduler.stop()
    market.stop()
    logger.info("VirtualGold Exchange backend stopped")


app = FastAPI(
    title=settings.APP_NAME,
    description="虚拟加密货币交易所模拟盘 API（所有交易均为虚拟记账，不涉及真实资金）",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS if settings.CORS_ORIGINS != ["*"] else ["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    started = time.time()
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Process-Time"] = f"{(time.time() - started) * 1000:.1f}ms"
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    errors = exc.errors()
    first = errors[0] if errors else {}
    loc = ".".join(str(x) for x in first.get("loc", []) if x not in ("body", "query", "path"))
    msg = first.get("msg", "请求参数校验失败")
    return JSONResponse(status_code=422, content={"detail": f"参数错误{('：' + loc) if loc else ''} - {msg}"})


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail}, headers=getattr(exc, "headers", None))


app.include_router(auth.router)
app.include_router(market_router.router)
app.include_router(trade.router)
app.include_router(account.router)
app.include_router(settings_router.router)
app.include_router(admin.router)
app.include_router(ws.router)
