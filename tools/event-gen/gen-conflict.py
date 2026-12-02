#!/usr/bin/env python3
"""冲突样本生成器。

一条事件分成三层：
1. 背景描述。交代地点、人物和这一株草为什么不够分。
2. 主角出演。三到五段，每段都有玩家自己的行为，以及玩家说出口的话。
3. 性格结果。性格选定应对之后，四档检定各写一段结果。
   掷点 0–99，减去该行的阳减阴。小于 15 大成，小于 45 成功，小于 75 失手，其余大败。
   修为 = 基数 × 2 / 1 / 0.5 / 0.25。

这一版只写一条样本，供讨论。不写入历练池，也不改 lianxi-100.json。
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out" / "conflict-sample.json"

WORDS = {
    ("fire", "yang"): "热血",
    ("fire", "yin"): "贪婪",
    ("water", "yang"): "包容",
    ("water", "yin"): "沉溺",
    ("wood", "yang"): "传承",
    ("wood", "yin"): "侵夺",
    ("metal", "yang"): "守正",
    ("metal", "yin"): "冷酷",
    ("earth", "yang"): "厚德",
    ("earth", "yin"): "吝啬",
}

TIERS = ("huge-success", "success", "failure", "huge-failure")
FACTORS = {
    "huge-success": 2,
    "success": 1,
    "failure": 0.5,
    "huge-failure": 0.25,
}
TIER_LINES = {"huge-success": 15, "success": 45, "failure": 75}

# 炼气前期突破门槛 100，基数取十分之一，与历练生成器相同。
BASE_GAIN = 10


def response(element: str, side: str, action: str, outcomes: dict[str, str]) -> dict:
    word = WORDS[(element, side)]
    results = {}
    for tier in TIERS:
        results[tier] = {
            "text": outcomes[tier],
            "cultivationFactor": FACTORS[tier],
            "cultivationGain": BASE_GAIN * FACTORS[tier],
        }
    return {
        "element": element,
        "side": side,
        "word": word,
        "text": action,
        "results": results,
    }


def beat(action: str, lines: list[tuple[str, str]]) -> dict:
    return {
        "action": action,
        "lines": [{"speaker": speaker, "text": text} for speaker, text in lines],
    }


def build_sample() -> dict:
    """坡上只剩一株止血草。同门要拿走，灵狐靠它止血。"""
    return {
        "id": "conflict-sample-01",
        "kind": "story",
        "realm": "炼气",
        "stage": "前期",
        "title": "坡上那株草",
        "location": "青林",
        "baseGain": BASE_GAIN,
        "background": (
            "晨雾还贴在青林的石阶上。你挎着空药篓上坡，来采师门今天点名的止血草。"
            "坡已经被先到的人踩过一遍，露水只在最里面那一丛还亮着。"
            "同门陈柿蹲在那里，手指按着唯一一株没断的草。"
            "草叶底下，一只后腿受伤的灵狐把身子缩得很低，鼻子顶着茎，血顺着毛滴进土里。"
            "草只有这一株。他要拿走，狐要靠它止血。"
        ),
        "performance": [
            beat(
                "你在坡下停住，把药篓放上石头，自己先走上去，脚步避开那丛草。",
                [
                    ("你", "陈柿，手松开。草还长在土里。"),
                    ("陈柿", "我先看见的。你来晚了。"),
                ],
            ),
            beat(
                "你在灵狐侧边蹲下，看清后腿的血还在往外渗，袖子却没有先伸出去。",
                [
                    ("你", "它腿上的血没止。这株现在是药。"),
                    ("陈柿", "药给人用。畜生自己会找地方躲。"),
                ],
            ),
            beat(
                "灵狐往你膝边挪了半寸。你用小臂挡住陈柿拔草的手，茎没有被扯动。",
                [
                    ("你", "再拔就断。断了，你和它都用不成。"),
                    ("陈柿", "那你说，这株归谁。"),
                ],
            ),
            beat(
                "你的手停在草叶上方。陈柿的指节发白，灵狐的呼吸一下一下喷在你腕上。",
                [
                    ("陈柿", "你今天到底帮谁？"),
                    ("你", "我按自己的规矩来。"),
                ],
            ),
        ],
        "play": {
            "pick": "在列出的应对里，取角色对应那一行里偏得更开的一侧。阳高于阴走阳面，阴高于阳走阴面。好几行同时偏开时，取阳减阴绝对值最大的一行。仍然并列时，按火、水、木、金、土的顺序取第一条。",
            "check": "应对选定后，只用这一行的阳减阴做检定。掷点取 0 到 99，再减去阳减阴。小于 15 是大成，小于 45 是成功，小于 75 是失手，其余是大败。修为等于基数乘以 2、1、0.5、0.25。",
        },
        "check": {
            "roll": "0-99",
            "adjust": "掷点 - (阳 - 阴)",
            "lines": TIER_LINES,
            "factors": FACTORS,
        },
        "responses": [
            response(
                "metal",
                "yang",
                "伤者先用这株草。你的份，我下山再补。",
                {
                    "huge-success": "你把陈柿的手从茎上拨开，蹲下去，把草叶揉软，按上灵狐的伤。你说：「先来后到我认。可它正在流血，药先给伤者。你的那份，我下山采了送去。」血在你掌心底下慢慢停住。陈柿看了你一会儿，把袖里的布条扔过来，让你把狐腿缠上。",
                    "success": "你按住草，先分出一半叶子给灵狐止血，根还留在土里。你说：「叶子救人，根归你。下山我再补一株。」陈柿哼了一声，没有再抢，盯着血止住才起身下山。",
                    "failure": "你说「伤者优先」的时候手慢了一步。陈柿把整株拔起，甩在石上，又踢翻你的药篓。灵狐只叼住一截叶子，血止了一点。你这一趟篓是空的，约定也没人认。",
                    "huge-failure": "你话音未落，陈柿已经把草连根拔走，转身下坡。你去拦，被他肩头顶开，跪在湿土上。灵狐的血还在滴。你喊他回来补药，他头也不回。",
                },
            ),
            response(
                "metal",
                "yin",
                "让开。草我拿走，谁再出声就谁吃亏。",
                {
                    "huge-success": "你站直，看着陈柿的眼睛，说：「让开。草我拿走。谁再出声，谁就吃亏。」他的手从茎上松开，退了半步。你把草连根拔起，收进篓里。灵狐不敢靠近，坡上只剩它的血。",
                    "success": "你伸手把草拔起，侧身挡住陈柿。你说：「今天这株归我。」他骂了一句，没敢动手。灵狐在后面跟着，你没有回头，篓里的草还带着湿土。",
                    "failure": "你去拔的时候，陈柿先抓住草茎。两人一扯，叶子从中间断开。你说「谁也别想独占」，可谁也没得到完整的一株，灵狐只舔到一点汁。",
                    "huge-failure": "你把话说硬了。陈柿叫来坡下两个人，一起把你推开。你说「草是我的」，声音落在人堆里，没有人让。草被他们拿走，你被推下石阶，篓也散了。",
                },
            ),
            response(
                "fire",
                "yang",
                "让开。它还在流血，我现在就把草给它。",
                {
                    "huge-success": "你挡在陈柿前面，说：「让开。它还在流血，我现在就把草给它。」话落，草叶已经按进灵狐的伤里。血止住时，他的手还停在半空。灵狐在你掌心里安静下来，没有再挣。",
                    "success": "你把草塞到灵狐嘴边，按住它的伤。你说：「人可以再采，它这一会儿等不得。」血慢慢止住。陈柿骂你多事，终究没有把草夺回去。",
                    "failure": "你冲上去的时候踩滑了，膝盖压断了草茎。你说「我来」，手却只抓住一截断叶。灵狐的伤没包上，陈柿也没抢到完整的药，两人都看着那滩被踩烂的绿。",
                    "huge-failure": "你挡得太猛，喊着「草给它」，陈柿一掌把你推开。草在拉扯里粉碎，汁沾了你满手。灵狐逃进林子，血一路滴进碎叶里。你跪在坡上，什么也没留住。",
                },
            ),
            response(
                "fire",
                "yin",
                "草和狐都归我。要抢，就拿东西来换。",
                {
                    "huge-success": "你一手按住草，一手拢住灵狐，说：「两样都归我。要抢，就拿东西来换。」陈柿摸出一枚灵石，换走了根。你留下叶子和狐，下山时它跟在身后，袖里还多了那枚灵石。",
                    "success": "你把草拔起，把灵狐抄进臂弯。你说：「今天这两样我都要。你拿得出什么，再来谈。」陈柿骂了一路，袖里空空，只能看着你下坡。",
                    "failure": "你两样都想要，嘴上说「拿东西来换」，手却先去抓狐。陈柿趁这一空把草抢走。狐从你臂弯里挣脱，跑进雾里。你站在坡上，一样没留下。",
                    "huge-failure": "你张口要价：「草和狐，都有价。」陈柿不谈了，叫坡下的人一起上手。你抓狐时把它的伤又扯开，它咬了你一口，逃进林子。草被夺走，你自己也挨了推搡。",
                },
            ),
            response(
                "earth",
                "yang",
                "汁给狐止血，根留给你。不够的，我再去找。",
                {
                    "huge-success": "你把草揉开，说：「汁给它止血，根留给你。不够的，我再去找。」汁止住了灵狐的血，根完好地递到陈柿手里。他在坡下又帮你翻出半株，这一趟谁都没空手。",
                    "success": "你把叶子捻出汁，涂上灵狐的伤，把根削干净交给陈柿。你说：「都少一点，都还能用。」两边都嫌少，但都收下了，人各自离开。",
                    "failure": "你说「分了还能用」，可这株太小。汁涂上去，血很快又渗出来；根瘦得不成药。陈柿把残根扔回地上，灵狐还在流血，你的手上全是绿。",
                    "huge-failure": "你刚把草揉开，汁还在指间，陈柿就把整株夺走。你说「先分」，他已经把根塞进袖里。汁洒在土上，狐和你都没分到，坡上只剩你跪着的两个手印。",
                },
            ),
        ],
    }


def fail(message: str) -> None:
    raise SystemExit(message)


def check_sample(event: dict) -> None:
    background = str(event.get("background") or "").strip()
    if len(background) < 80:
        fail(f"背景描述过短：{len(background)} 字")
    if "你" not in background:
        fail("背景里要看见主角")
    beats = event.get("performance")
    if not isinstance(beats, list) or not 3 <= len(beats) <= 5:
        fail("主角出演应是 3 到 5 段")
    spoken_by_player = 0
    for index, item in enumerate(beats, start=1):
        action = str(item.get("action") or "").strip()
        if len(action) < 12 or "你" not in action:
            fail(f"第 {index} 段行为没有写出主角在做什么")
        lines = item.get("lines")
        if not isinstance(lines, list) or len(lines) < 2:
            fail(f"第 {index} 段对话不足两句")
        speakers = []
        for line in lines:
            speaker = str(line.get("speaker") or "").strip()
            text = str(line.get("text") or "").strip()
            if not speaker or len(text) < 4:
                fail(f"第 {index} 段有一句对话是空的")
            speakers.append(speaker)
        if "你" not in speakers:
            fail(f"第 {index} 段主角没有说话")
        spoken_by_player += speakers.count("你")
    if spoken_by_player < 3:
        fail("主角说出口的话不足三句")
    responses = event["responses"]
    if len(responses) < 2:
        fail("冲突至少要有两种性格应对")
    seen_words = []
    seen_texts = []
    for item in responses:
        key = (item["element"], item["side"])
        if WORDS.get(key) != item["word"]:
            fail(f"性格词和五行对不上：{item['word']}")
        if item["word"] in seen_words:
            fail(f"应对重复：{item['word']}")
        seen_words.append(item["word"])
        action = str(item.get("text") or "").strip()
        if len(action) < 8:
            fail(f"{item['word']} 的应对太短")
        results = item["results"]
        if tuple(results) != TIERS:
            fail(f"{item['word']} 的四档不齐")
        for tier in TIERS:
            row = results[tier]
            text = str(row.get("text") or "").strip()
            if len(text) < 40 or "你" not in text:
                fail(f"{item['word']} 的 {tier} 结果没有写成主角的经过")
            if text in seen_texts:
                fail(f"结果正文重复：{text}")
            seen_texts.append(text)
            if row["cultivationFactor"] != FACTORS[tier]:
                fail(f"{item['word']} 的 {tier} 倍数不对")
            expected = event["baseGain"] * FACTORS[tier]
            if row["cultivationGain"] != expected:
                fail(f"{item['word']} 的 {tier} 修为应为 {expected}")
    if event["check"]["lines"] != TIER_LINES:
        fail("检定档线被改过")
    if event["check"]["factors"] != FACTORS:
        fail("检定倍数被改过")


def main() -> None:
    event = build_sample()
    check_sample(event)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(event, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    words = "、".join(item["word"] for item in event["responses"])
    player_lines = sum(
        1
        for beat in event["performance"]
        for line in beat["lines"]
        if line["speaker"] == "你"
    )
    print(f"写入 {OUT}")
    print(f"背景 {len(event['background'])} 字，主角出演 {len(event['performance'])} 段、说了 {player_lines} 句")
    print(f"性格结果 {len(event['responses'])} 种：{words}。每种 {len(TIERS)} 档，基数 {event['baseGain']}")


if __name__ == "__main__":
    main()
