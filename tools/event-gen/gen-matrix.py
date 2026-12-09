#!/usr/bin/env python3
"""按冻结的世界设定生成奇遇，写出游戏用的事件池。

三个境界各四十条：二十条单人，二十条双人。每一条只推设定里的一下变化。
用法：在仓库根目录执行
    python3 tools/event-gen/gen-matrix.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from slot_event_gen import assemble_pool as assemble  # noqa: E402

VOICE = "奇遇按审阅页的句槽拼接。地点、物品、功法、人物是接口输入，句子按这个顺序写进事件表。"

OUT = ROOT / "out" / "events.json"
PREVIEW = ROOT / "out" / "matrix-preview.json"


def main() -> None:
    events = assemble()
    payload = {
        "voice": VOICE,
        "conflict": "奇遇",
        "world": "tools/world-gen/out/world-seed-1.json",
        "count": len(events),
        "events": events,
    }
    text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    OUT.write_text(text, encoding="utf-8")
    PREVIEW.write_text(text, encoding="utf-8")
    print(f"写出 {len(events)} 条 → {OUT.relative_to(ROOT.parent.parent)}")
    for event in events:
        company = "多人" if event.get("together") else "单人"
        print(f"- {event['realm']}·{event['stage']}·{company}｜{event['title']}")


if __name__ == "__main__":
    main()
