#!/usr/bin/env python3
"""阴面门槛日常。和分层 99 同一张境界×阶位表，每条多一道阴面门槛。

分层 99 本身没有逐条门槛。这里按同样的 9 阶 × 11 件补 99 条，
门槛在五行阴面之间轮换，最低为 1。修为基数与分层生成器相同。
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out", "yin-99.json")

THRESHOLDS = {
    ("炼气", "前期"): 100,
    ("炼气", "中期"): 240,
    ("炼气", "后期"): 430,
    ("筑基", "前期"): 700,
    ("筑基", "中期"): 1080,
    ("筑基", "后期"): 1600,
    ("金丹", "前期"): 2300,
    ("金丹", "中期"): 3200,
    ("金丹", "后期"): 3200,
}

CHORES = ("采药", "挑水", "守夜", "赶集", "帮工", "巡山", "抄经", "修补", "试药", "洒扫", "值守")
YIN = (
    ("fire", "贪婪"),
    ("water", "沉溺"),
    ("wood", "侵夺"),
    ("metal", "冷酷"),
    ("earth", "吝啬"),
)


def base_gain(realm, stage):
    return max(1, round(THRESHOLDS[(realm, stage)] / 10))


def event_for(realm, stage, index, chore):
    gain = base_gain(realm, stage)
    light = max(1, round(gain * 0.7))
    prefix = {"炼气": "lianqi", "筑基": "zhuji", "金丹": "jindan"}[realm]
    stage_no = {"前期": 1, "中期": 2, "后期": 3}[stage]
    element, word = YIN[index % len(YIN)]
    return {
        "id": "yin-tier-%s-%d-%02d" % (prefix, stage_no, index + 1),
        "kind": "daily",
        "realm": realm,
        "stage": stage,
        "title": "%s%s·%s阴面" % (realm, stage, chore),
        "text": "这件%s要%s压过阳面才接得住。%s%s的日子里，事情本身不大，心性偏了才会把路走窄。"
        % (chore, word, realm, stage),
        "gate": {"element": element, "side": "yin", "min": 1},
        "options": [
            {
                "text": "顺着%s把%s做满" % (word, chore),
                "cultivationGain": gain,
                "staminaCost": 8,
                "outcome": "你按%s的路子把%s做完。修为进来了，这笔账也记在阴面上。" % (word, chore),
            },
            {
                "text": "只露一半%s" % word,
                "cultivationGain": light,
                "outcome": "你把%s收着，%s只做到能交差。进益少些。" % (word, chore),
            },
        ],
    }


def main():
    events = []
    for realm in ("炼气", "筑基", "金丹"):
        for stage in ("前期", "中期", "后期"):
            for index, chore in enumerate(CHORES):
                events.append(event_for(realm, stage, index, chore))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as handle:
        json.dump(events, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    yin = [event for event in events if event["gate"]["side"] == "yin"]
    assert len(events) == 99
    assert len(yin) == 99
    print("count", len(events))
    print("path", OUT)


if __name__ == "__main__":
    main()
