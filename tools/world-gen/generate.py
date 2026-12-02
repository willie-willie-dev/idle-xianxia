"""按种子从设定库里抽一套灵植、灵兽、神器。同一条东西换种子也不改颜色、形态和性子。"""

from __future__ import annotations

import argparse
import json
import random
from dataclasses import dataclass
from pathlib import Path

from catalog import POOLS, Kind, Setting
from lands import LANDS, LAND_BY_ID, Land
from lore import LORE

EACH = 3
ROOT = Path(__file__).resolve().parents[2]
JSON_PATH = Path(__file__).resolve().parent / "out" / "world-seed-1.json"
SQL_PATH = ROOT / "db" / "world-model.sql"


@dataclass(frozen=True)
class Being:
    key: str
    kind: Kind
    name: str
    land_id: str
    land_name: str
    color: str
    form: str
    nature: str

    def as_json(self) -> dict[str, str]:
        return {
            "key": self.key,
            "kind": self.kind,
            "name": self.name,
            "landId": self.land_id,
            "landName": self.land_name,
            "color": self.color,
            "form": self.form,
            "nature": self.nature,
        }


@dataclass(frozen=True)
class World:
    seed: int
    plants: tuple[Being, ...]
    beasts: tuple[Being, ...]
    artifacts: tuple[Being, ...]

    def beings(self) -> tuple[Being, ...]:
        return self.plants + self.beasts + self.artifacts

    def as_json(self) -> dict[str, object]:
        return {
            "seed": self.seed,
            "lands": [
                {"id": land.id, "name": land.name, "dominant": land.dominant}
                for land in LANDS
            ],
            "plants": [item.as_json() for item in self.plants],
            "beasts": [item.as_json() for item in self.beasts],
            "artifacts": [item.as_json() for item in self.artifacts],
        }


def _materialize(setting: Setting) -> Being:
    land: Land = LAND_BY_ID[setting.land_id]
    return Being(
        key=setting.key,
        kind=setting.kind,
        name=setting.name,
        land_id=land.id,
        land_name=land.name,
        color=setting.color,
        form=setting.form,
        nature=setting.nature,
    )


def _pick(rng: random.Random, pool: tuple[Setting, ...], count: int) -> tuple[Being, ...]:
    if count > len(pool):
        raise ValueError(f"设定只有 {len(pool)} 条，抽不到 {count} 条")
    chosen = list(pool)
    rng.shuffle(chosen)
    return tuple(_materialize(item) for item in chosen[:count])


def generate_world(seed: int, each: int = EACH) -> World:
    rng = random.Random(seed)
    return World(
        seed=seed,
        plants=_pick(rng, POOLS["plant"], each),
        beasts=_pick(rng, POOLS["beast"], each),
        artifacts=_pick(rng, POOLS["artifact"], each),
    )


def _quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def to_sql(world: World) -> str:
    lines = [
        "-- 意图：写入极小世界的第一套设定。七块灵地，以及种子 1 抽出的灵植、灵兽、神器。",
        "-- 每条都带着已经定下的颜色、形态、性子，并挂在一块灵地上。事件生成以后读这套，不再临场现编。",
        "-- 请在 dengxian_mvp 上执行。",
        "",
        "CREATE TABLE spirit_lands (",
        "  id VARCHAR(32) NOT NULL,",
        "  name VARCHAR(16) NOT NULL,",
        "  dominant VARCHAR(16) NOT NULL,",
        "  PRIMARY KEY (id)",
        ");",
        "",
        "CREATE TABLE world_beings (",
        "  world_seed INT NOT NULL,",
        "  being_key VARCHAR(32) NOT NULL,",
        "  kind ENUM('plant', 'beast', 'artifact') NOT NULL,",
        "  name VARCHAR(32) NOT NULL,",
        "  land_id VARCHAR(32) NOT NULL,",
        "  color VARCHAR(64) NOT NULL,",
        "  form VARCHAR(128) NOT NULL,",
        "  nature VARCHAR(255) NOT NULL,",
        "  PRIMARY KEY (world_seed, being_key),",
        "  CONSTRAINT fk_world_being_land FOREIGN KEY (land_id) REFERENCES spirit_lands (id)",
        ");",
        "",
        "INSERT INTO spirit_lands (id, name, dominant) VALUES",
    ]
    land_rows = [
        f"  ({_quote(land.id)}, {_quote(land.name)}, {_quote(land.dominant)})"
        for land in LANDS
    ]
    lines.append(",\n".join(land_rows) + ";")
    lines.append("")
    lines.append(
        "INSERT INTO world_beings (world_seed, being_key, kind, name, land_id, color, form, nature) VALUES"
    )
    being_rows = []
    for being in world.beings():
        being_rows.append(
            "  ("
            + ", ".join(
                [
                    str(world.seed),
                    _quote(being.key),
                    _quote(being.kind),
                    _quote(being.name),
                    _quote(being.land_id),
                    _quote(being.color),
                    _quote(being.form),
                    _quote(being.nature),
                ]
            )
            + ")"
        )
    lines.append(",\n".join(being_rows) + ";")
    lines.append("")
    return "\n".join(lines)


def catalog_payload() -> dict[str, object]:
    beings: list[dict[str, str]] = []
    for pool in POOLS.values():
        for setting in pool:
            row = _materialize(setting).as_json()
            origin, qi = LORE[setting.key]
            row["origin"] = origin
            row["qi"] = qi
            beings.append(row)
    return {
        "lands": [
            {"id": land.id, "name": land.name, "dominant": land.dominant}
            for land in LANDS
        ],
        "beings": beings,
    }


def freeze_seed_one() -> World:
    world = generate_world(1)
    JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    JSON_PATH.write_text(
        json.dumps(world.as_json(), ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    SQL_PATH.write_text(to_sql(world), encoding="utf-8")
    return world


def main() -> None:
    parser = argparse.ArgumentParser(description="抽出一套极小世界并定下来")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--freeze", action="store_true", help="把种子 1 写进 JSON 和 SQL")
    parser.add_argument("--catalog", action="store_true", help="打印全部灵地和设定库，不抽种子")
    args = parser.parse_args()
    if args.catalog:
        print(json.dumps(catalog_payload(), ensure_ascii=False))
        return
    if args.freeze:
        world = freeze_seed_one()
        print(f"已定下种子 {world.seed}：灵植 {len(world.plants)}，灵兽 {len(world.beasts)}，神器 {len(world.artifacts)}")
        return
    world = generate_world(args.seed)
    print(json.dumps(world.as_json(), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
