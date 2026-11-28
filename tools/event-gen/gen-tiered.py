#!/usr/bin/env python3
"""本地生成可重复日常。不请求网络。

九个阶位各 11 条，共 99 条。成功档修为约为该阶突破所需的十分之一，
大成 / 失手 / 大败仍由游戏里的 2 / 1 / 0.5 / 0.25 去乘，这里只写成功基数。
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out", "tiered-99.json")

# 突破所需修为（离开本阶的 nextThreshold）。金丹·后期已是顶阶，阈值回落到 3200。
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


def base_gain(realm, stage):
    return max(1, round(THRESHOLDS[(realm, stage)] / 10))


def event_for(realm, stage, index, chore):
    gain = base_gain(realm, stage)
    light = max(1, round(gain * 0.7))
    prefix = {"炼气": "lianqi", "筑基": "zhuji", "金丹": "jindan"}[realm]
    stage_no = {"前期": 1, "中期": 2, "后期": 3}[stage]
    return {
        "id": "daily-tier-%s-%d-%02d" % (prefix, stage_no, index + 1),
        "kind": "daily",
        "realm": realm,
        "stage": stage,
        "title": "%s%s·%s" % (realm, stage, chore),
        "text": "你在%s%s的日子里接手一件%s。事不大，做完手里仍有一点温热的灵气。" % (realm, stage, chore),
        "options": [
            {
                "text": "把%s做满" % chore,
                "cultivationGain": gain,
                "staminaCost": 8,
                "outcome": "你把%s从头做到尾，汗湿了里衣，经脉里却多了一截用得上的修为。" % chore,
            },
            {
                "text": "省着力气做完",
                "cultivationGain": light,
                "outcome": "你没有逞能，只把%s做到能交差。修为进得慢些，体力也留得住。" % chore,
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
    print("count", len(events))
    print("path", OUT)
    seen = {}
    for event in events:
        key = (event["realm"], event["stage"])
        seen[key] = seen.get(key, 0) + 1
        assert event["options"][0]["cultivationGain"] == base_gain(*key)
    for key in THRESHOLDS:
        print("%s%s threshold=%s base=%s n=%s" % (key[0], key[1], THRESHOLDS[key], base_gain(*key), seen[key]))


if __name__ == "__main__":
    main()
