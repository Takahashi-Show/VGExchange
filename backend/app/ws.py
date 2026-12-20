"""WebSocket endpoint pushing real-time market tickers to connected clients."""
from __future__ import annotations

import asyncio
import logging
import time

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from .services.market import market

logger = logging.getLogger("virtualgold.ws")
router = APIRouter()


@router.websocket("/ws/market")
async def market_socket(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            await websocket.send_json({
                "type": "tickers",
                "data": market.get_tickers(),
                "status": market.status(),
                "ts": int(time.time() * 1000),
            })
            await asyncio.sleep(1.0)
    except WebSocketDisconnect:
        pass
    except Exception as exc:  # pragma: no cover - connection reset etc.
        logger.debug("market websocket closed: %s", exc)
