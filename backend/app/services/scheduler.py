"""Background scheduler: limit-order matching, TP/SL & liquidation checks and funding settlement."""
from __future__ import annotations

import logging
import threading
import time

from ..database import SessionLocal
from . import trading

logger = logging.getLogger("virtualgold.scheduler")


class TradingScheduler:
    def __init__(self) -> None:
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._last_funding = 0.0

    def start(self) -> None:
        if self._thread is None:
            self._thread = threading.Thread(target=self._loop, name="trading-scheduler", daemon=True)
            self._thread.start()
            logger.info("Trading scheduler started")

    def stop(self) -> None:
        self._stop.set()

    def _loop(self) -> None:
        while not self._stop.is_set():
            started = time.time()
            # 1) limit order matching
            db = SessionLocal()
            try:
                trading.matching_engine_tick(db)
            except Exception as exc:  # pragma: no cover
                db.rollback()
                logger.exception("Matching tick failed: %s", exc)
            finally:
                db.close()

            # 2) risk engine (TP/SL + liquidations)
            db = SessionLocal()
            try:
                trading.risk_check_all(db)
                db.commit()
            except Exception as exc:  # pragma: no cover
                db.rollback()
                logger.exception("Risk tick failed: %s", exc)
            finally:
                db.close()

            # 3) funding settlement (cheap check every 15s; settles on interval boundaries)
            if time.time() - self._last_funding >= 15:
                self._last_funding = time.time()
                db = SessionLocal()
                try:
                    count = trading.settle_funding(db)
                    db.commit()
                    if count:
                        logger.info("Funding settled for %d positions", count)
                except Exception as exc:  # pragma: no cover
                    db.rollback()
                    logger.exception("Funding settlement failed: %s", exc)
                finally:
                    db.close()

            elapsed = time.time() - started
            self._stop.wait(max(0.2, 1.0 - elapsed))


scheduler = TradingScheduler()
