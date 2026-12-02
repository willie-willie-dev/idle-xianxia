"""七块灵地。id 与 mvp/src/data/locations.ts 一致，世界里的东西都挂在这里。"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Land:
    id: str
    name: str
    dominant: str


LANDS: tuple[Land, ...] = (
    Land("metal-vein", "金脉", "metal"),
    Land("wood-grove", "青林", "wood"),
    Land("spirit-spring", "灵泉", "water"),
    Land("volcano", "火山", "fire"),
    Land("earth-field", "厚土", "earth"),
    Land("void-rift", "空寂", "void"),
    Land("chaos-sea", "混沌", "chaos"),
)

LAND_BY_ID = {land.id: land for land in LANDS}
