#!/usr/bin/env python3
"""用重构后的 v2 小说奇遇生成器生成样例，写入 tools/event-gen/out/novel-sample.json。

用法：在仓库根目录执行
    python3 tools/event-gen/gen-novel-sample.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from novel_event_gen import VOICE, build_sample_pair  # noqa: E402

OUT = ROOT / "out" / "novel-sample.json"


def main() -> None:
    events = build_sample_pair()
    payload = {
        "generator": "novel_event_gen.v2",
        "voice": VOICE,
        "world": "tools/world-gen/out/world-seed-1.json",
        "count": len(events),
        "events": events,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    rel = OUT.relative_to(ROOT.parent.parent)
    print(f"写出 {len(events)} 条完整样例 → {rel}")
    for event in events:
        company = "双人（含五种关系分支）" if event.get("together") else "单人"
        print(
            f"- {event['id']}｜{event['realm']}·{event['stage']}·{company}｜{event['title']}（开篇 {len(event['background'])} 字，演进 {len(event['performance'])} 幕，应对 {len(event['responses'])} 类）"
        )


if __name__ == "__main__":
    main()
