"""baseline schema for VirtualGold Exchange

Revision ID: 0001_initial
Revises:
Create Date: 2025-01-01
"""
from alembic import op

from app.database import Base
from app import models  # noqa: F401

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # The ORM metadata is the single source of truth; this baseline creates all tables idempotently.
    Base.metadata.create_all(bind=op.get_bind(), checkfirst=True)


def downgrade() -> None:
    Base.metadata.drop_all(bind=op.get_bind())
