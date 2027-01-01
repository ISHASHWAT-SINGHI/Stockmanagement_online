"""Merge the refund mode and lookup index migrations

Revision ID: e2b7c4d91a60
Revises: 91b5d1548229, c8e5a1f27b34
Create Date: 2027-01-01 14:00:00.000000

Joins two migrations that were both written on top of 9b7f6c4d2e10. No schema change of its own.
"""
from typing import Sequence, Union


# revision identifiers, used by Alembic.
revision: str = "e2b7c4d91a60"
down_revision: Union[str, Sequence[str], None] = ("91b5d1548229", "c8e5a1f27b34")
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
