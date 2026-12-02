"""极小世界：灵地，以及种子 1 定下的灵植、灵兽、神器。

Revision ID: 20261201_0002
Revises: 20261123_0001
Create Date: 2026-12-01

语句来自 db/world-model.sql。请天道执行，这里不连库。

"""

from pathlib import Path
from typing import Sequence, Union

from alembic import op

revision: str = "20261201_0002"
down_revision: Union[str, Sequence[str], None] = "20261123_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _statements() -> list[str]:
    text = Path(__file__).resolve().parents[2].joinpath("world-model.sql").read_text(encoding="utf-8")
    chunks: list[str] = []
    buf: list[str] = []
    for line in text.splitlines():
        if line.startswith("--"):
            continue
        if line.strip() == "":
            continue
        buf.append(line)
        if line.endswith(";"):
            chunks.append("\n".join(buf))
            buf = []
    if buf:
        raise RuntimeError("world-model.sql 有未结束的语句")
    return chunks


def upgrade() -> None:
    for statement in _statements():
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS world_beings")
    op.execute("DROP TABLE IF EXISTS spirit_lands")
