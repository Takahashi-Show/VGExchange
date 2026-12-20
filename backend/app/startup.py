"""Database bootstrap: Alembic migration (fallback create_all), seed data and runtime config."""
from __future__ import annotations

import logging
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from .config import settings
from .database import Base, SessionLocal, engine
from . import models  # noqa: F401  (register metadata)
from .routers.admin import apply_runtime_config
from .seed import seed_all

logger = logging.getLogger("virtualgold.startup")
BACKEND_DIR = Path(__file__).resolve().parent.parent


def run_migrations() -> None:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", settings.DATABASE_URL)
    command.upgrade(cfg, "head")


def init_database() -> None:
    try:
        run_migrations()
        logger.info("Alembic migrations applied")
    except Exception as exc:
        logger.warning("Alembic upgrade failed (%s); falling back to metadata.create_all", exc)
        Base.metadata.create_all(bind=engine)
    # Defensive: make sure any newly added tables exist even if alembic revision is behind.
    Base.metadata.create_all(bind=engine, checkfirst=True)
    inspector = inspect(engine)
    if "users" not in inspector.get_table_names():  # pragma: no cover
        raise RuntimeError("Database schema initialisation failed")
    db = SessionLocal()
    try:
        seed_all(db)
        apply_runtime_config(db, sync_pair_fees=False)
    finally:
        db.close()
    logger.info("Database ready and seeded")
