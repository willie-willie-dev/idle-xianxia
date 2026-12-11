"""按审阅页的句槽拼奇遇。

每条事件先记下接口输入：地点、物品（这一场的实体）、功法、双人再加人物。
句子按审阅页的顺序拼进 slots。同来、先到的初遇接在到来后面；后到、伏击接在看见这件东西之后。
人名不写死，双人用〈npc〉，仇用〈grudge〉，显示时才换上。
选项和修为仍沿用各场面已经写好的性格应对，结算句前面接上功法按性格用法抽出的那一档。
"""

from __future__ import annotations

import json
import re
import subprocess
import zlib
from pathlib import Path

from novel_event_gen import (
    MEETING_KINDS,
    REALM_KEY,
    STAGE_KEY,
    WEEKS,
    WORDS,
    base_gain_for,
    gain_for_word,
    load_world,
)
from novel_library import frames_by_moment
from event_place_gen import wonder_for
from method_gen import PERSONALITY_USE
from world_event_gen import FACTORS, TIERS, _place, attach_rewards

ROOT = Path(__file__).resolve().parent

BOOKS = {
    "炼气": ("青岚引息", "流光淬脉", "坤元守一", "太白敛锋", "玄泉照影"),
    "筑基": ("青帝结庐", "离明铸骨", "紫府镇岳", "白虹贯岳", "玄冥沉渊"),
    "金丹": ("青华化丹", "九转真焰", "坤鼎承天", "金阙不夜", "玉液还丹"),
}
TIER_CN = {
    "huge-success": "通过很多",
    "success": "通过",
    "failure": "勉强",
    "huge-failure": "不通过",
}
MEETINGS = ("同来", "先到", "后到", "伏击")
EARLY = {"同来", "先到"}
OWN_WORDS = ("热血", "贪婪", "包容", "沉溺", "传承", "侵夺", "守正", "冷酷", "厚德", "吝啬")
RELATION_OF = {
    "stranger": "生人",
    "familiar": "熟识",
    "friend": "朋友",
    "sect": "同门",
    "grudge": "仇",
}
ACT_OF = {
    "生人": "打招呼",
    "熟识": "叙旧",
    "朋友": "打招呼",
    "同门": "打招呼",
    "仇": "记仇",
}
OLD_OF = {
    "熟识": "熟识",
    "朋友": "朋友",
    "同门": "同门",
}

SEE = {
    "stranger": "那人的目光落在{name}上，一直没有出声。",
    "familiar": "〈npc〉也看见了{name}，视线没有再移开。",
    "friend": "〈npc〉朝{name}努了努下巴。",
    "sect": "〈npc〉先看了你一眼，再看{name}。",
    "grudge": "〈npc〉嘴角冷冷一扯，视线钉在{name}上。",
}
HAND = {
    "stranger": "那人盯着{name}，手伸过来，没有先开口。",
    "familiar": "〈npc〉的手抬了一抬，没有先碰。",
    "friend": "〈npc〉见你还没上前，伸手指向{name}。",
    "sect": "〈npc〉按旧例没有先动，手停在{name}前面。",
    "grudge": "〈npc〉盯着{name}，手已经伸到你和它中间。",
}


def _load_js(filename: str, names: tuple[str, ...]) -> dict:
    script = ROOT / filename
    returns = ", ".join(names)
    code = (
        "const fs = require('fs');\n"
        f"const src = fs.readFileSync({json.dumps(str(script))}, 'utf8');\n"
        f"const out = new Function(src + '\\nreturn {{ {returns} }};')();\n"
        "process.stdout.write(JSON.stringify(out));\n"
    )
    result = subprocess.run(["node", "-e", code], check=True, capture_output=True, text=True)
    return json.loads(result.stdout)


def load_catalogs() -> dict:
    place_item = _load_js("place-item-lib.js", ("places", "items"))
    methods = _load_js("method-lib.js", ("techniqueBooks",))
    people = _load_js("person-lib.js", ("people", "oldMatters"))
    html = (ROOT / "event-gen-canvas-pair.html").read_text(encoding="utf-8")
    start = html.index("const meetActs = ")
    end = html.index("const pairActions = ", start)
    acts = json.loads(
        subprocess.run(
            ["node", "-e", "const src = require('fs').readFileSync(0, 'utf8'); const out = new Function(src + '\\nreturn meetActs;')(); process.stdout.write(JSON.stringify(out));"],
            input=html[start:end],
            check=True,
            capture_output=True,
            text=True,
        ).stdout
    )
    return {
        "places": place_item["places"],
        "items": place_item["items"],
        "books": methods["techniqueBooks"],
        "people": people["people"],
        "oldMatters": people["oldMatters"],
        "meetActs": acts,
    }


def _pick(key: str, options: tuple[str, ...]) -> str:
    return options[zlib.crc32(key.encode()) % len(options)]


def _grade(book: dict, word: str, tier: str) -> str:
    grades = book["grades"]
    use = PERSONALITY_USE[word]
    block = grades.get(use)
    if isinstance(block, dict):
        return block[TIER_CN[tier]]
    return grades[TIER_CN[tier]]


def _line(lines: list, role: str, nth: int = 0) -> str:
    found = [row for row in lines if row[0] == role]
    pack = found[nth] if nth < len(found) else found[0]
    return pack[1][0]


def _attr(person: dict, key: str) -> str:
    for name, value in person["attrs"]:
        if name == key:
            return value
    return ""


def _finish(text: str) -> str:
    text = text.strip()
    if text and not text.endswith(("。", "！", "？")):
        text += "。"
    return text


def _debut(person: dict, stranger: bool) -> str:
    text = _line(person["lines"], "填入")
    if stranger:
        return text.replace("对方", "那人")
    rest = re.sub(r"^对方是个[^，]+，", "", text)
    return "〈npc〉" + rest


def _who(kind: str) -> str:
    return "那人" if kind == "stranger" else "〈npc〉"


def _meet_line(kind: str, meeting: str, spot: str) -> str:
    who = _who(kind)
    if meeting == "同来":
        return f"{who}一直走在你身侧，进了{spot}才松开半步。"
    if meeting == "先到":
        return f"{spot}已经有人先到。你再走近一步，{who}转过身来。"
    if meeting == "后到":
        return f"{who}从{spot}外走进来，在离你几步的地方站住。"
    return f"{who}伏在{spot}外，等你走到跟前，才从侧面站出来。"


def _behavior(catalog: dict, kind: str, own: str, person: dict) -> str:
    relation = RELATION_OF[kind]
    act = ACT_OF[relation]
    text = catalog["meetActs"][act][own]
    who = _who(kind)
    text = text.replace("〈同行〉", who)
    if act == "叙旧":
        matter = catalog["oldMatters"][OLD_OF[relation]]
        text = text.replace("〈旧事〉", matter)
    if act == "记仇":
        text = text.replace("〈仇因〉", "〈grudge〉")
    return text


def _person_slots(catalog: dict, kind: str, meeting: str, spot: str, name: str, person: dict, own: str) -> list[dict]:
    return [
        {"label": "初遇", "text": _meet_line(kind, meeting, spot), "phase": "story"},
        {"label": "行为", "text": _behavior(catalog, kind, own, person), "phase": "story"},
        {"label": "登场", "text": _debut(person, kind == "stranger"), "phase": "story"},
        {"label": "4e 同行见物", "text": SEE[kind].format(name=name), "phase": "story"},
        {"label": "4f 同行动手", "text": HAND[kind].format(name=name), "phase": "story"},
    ]


def _body(frame) -> str:
    parts = [part for part in frame.entry.split("。") if part.strip()]
    if len(parts) >= 2:
        return _finish("。".join(parts[1:]))
    return "你在原地把气停了一停。"


def _wonder(place: dict, spot: str) -> str:
    lines = wonder_for(spot) or wonder_for(place.get("spot", ""))
    if lines:
        return "".join(lines)
    return _line(place["lines"], "奇景", 0)


def _arrival(place: dict, land: str, spot: str) -> str:
    if place["spot"] == spot:
        return _line(place["lines"], "落点")
    return f"你走到{land}的{spot}。"


def _event_id(realm: str, stage: str, together: bool, frame) -> str:
    company = "together" if together else "solo"
    slug = frame.key if frame.stable else f"{frame.key}-{frame.moment}"
    return f"world-{REALM_KEY[realm]}-{STAGE_KEY[stage]}-{company}-{slug}"


def render_slot(catalog: dict, being: dict, frame, realm: str, stage: str, together: bool) -> dict:
    land = being["landName"]
    place = catalog["places"][land]
    name = being["name"]
    event_id = _event_id(realm, stage, together, frame)
    technique = _pick(event_id + ":book", BOOKS[realm])
    book = catalog["books"][technique]
    place_lines = place["lines"]
    story = [
        {"label": "1a 触感", "text": _line(place_lines, "描述", 0), "phase": "story"},
        {"label": "1b 声色", "text": _line(place_lines, "描述", 1), "phase": "story"},
        {"label": "1b 奇景", "text": _wonder(place, frame.spot), "phase": "story"},
        {"label": "2a 到来", "text": _arrival(place, land, frame.spot), "phase": "story"},
    ]
    body = {"label": "2b 身体", "text": _body(frame), "phase": "story"}
    sight = [
        {"label": "3a 初见", "text": _finish(frame.sighting), "phase": "story"},
        {"label": "4c 识破", "text": _finish(frame.probe), "phase": "story"},
    ]
    meetings: dict[str, dict] = {}
    person_name = ""
    meeting = ""
    own = ""
    if together:
        walkers = tuple(
            key for key, person in catalog["people"].items() if _attr(person, "同行") == "跟着走"
        )
        person_name = _pick(event_id + ":person", walkers)
        person = catalog["people"][person_name]
        meeting = _pick(event_id + ":meet", MEETINGS)
        own = _pick(event_id + ":own", OWN_WORDS)
        blocks = {
            kind: _person_slots(catalog, kind, meeting, frame.spot, name, person, own)
            for kind in MEETING_KINDS
        }
        person_block = blocks["stranger"]
        head, tail = person_block[:3], person_block[3:]
        if meeting in EARLY:
            story.extend(head)
            story.append(body)
            story.extend(sight)
            story.extend(tail)
        else:
            story.append(body)
            story.extend(sight)
            story.extend(person_block)
        for kind in MEETING_KINDS:
            meetings[kind] = {
                "tail": blocks[kind][0]["text"],
                "performance": [],
                "slots": blocks[kind],
            }
    else:
        story.append(body)
        story.extend(sight)
        story.append({"label": "4 临界", "text": _finish(frame.solo_turn), "phase": "story"})
        story.append({"label": "4 收势", "text": _finish(frame.solo_poise), "phase": "story"})

    base = base_gain_for(realm, stage)
    responses = []
    options = []
    for element, side, word in WORDS:
        stance = frame.stances[word]
        choice = stance.together_choice if together else stance.solo_choice
        raw_results = stance.together_results if together else stance.solo_results
        gain = gain_for_word(base, word)
        results = {}
        for tier in TIERS:
            graded = _grade(book, word, tier) + raw_results[tier]
            results[tier] = {
                "text": graded,
                "cultivationFactor": FACTORS[tier],
                "cultivationGain": gain * FACTORS[tier],
            }
        responses.append(
            {
                "element": element,
                "side": side,
                "word": word,
                "text": choice,
                "results": results,
            }
        )
        options.append(
            {
                "text": choice,
                "outcome": results["success"]["text"],
                "cultivationGain": gain,
                "staminaCost": 10,
            }
        )

    background = "".join(slot["text"] for slot in story)
    event = {
        "id": event_id,
        "kind": "story",
        "realm": realm,
        "stage": stage,
        "title": f"{frame.spot}的{name}·{frame.pair_tag if together else frame.solo_tag}",
        "location": land,
        "weeks": WEEKS[stage],
        "baseGain": base,
        "text": background,
        "background": background,
        "inputs": {
            "place": land,
            "spot": frame.spot,
            "item": name,
            "itemKey": frame.key,
            "technique": technique,
            "person": person_name or None,
            "meeting": meeting or None,
            "ownWord": own or None,
            "relation": "生人" if together else None,
        },
        "slots": story,
        "performance": [],
        "responses": responses,
        "options": options,
        "together": together,
    }
    if together:
        event["meetings"] = meetings
        event["npc"] = {"slot": "〈npc〉", "claim": frame.rival.claim, "press": frame.rival.press}
    return event


def assemble_pool() -> list[dict]:
    catalog = load_catalogs()
    beings = load_world()
    frames = frames_by_moment(beings)
    events = []
    for realm, stage, moment in _place(beings):
        frame = frames[(moment["key"], moment["moment"])]
        being = beings[moment["key"]]
        events.append(render_slot(catalog, being, frame, realm, stage, False))
        events.append(render_slot(catalog, being, frame, realm, stage, True))
    stories = [event["background"] for event in events]
    if len(stories) != len(set(stories)):
        raise RuntimeError("不同场面拼出了同一段正文")
    if len(events) != 120:
        raise RuntimeError(f"应是 120 条，实际 {len(events)}")
    for event in events:
        labels = [slot["label"] for slot in event["slots"] if slot["phase"] == "story"]
        sight = labels.index("3a 初见")
        found = labels.index("4c 识破")
        if sight > found:
            raise RuntimeError(f"{event['id']} 初见排在识破后面")
        if event["together"]:
            meet = labels.index("初遇")
            debut = labels.index("登场")
            seen = labels.index("4e 同行见物")
            if not meet < debut < seen:
                raise RuntimeError(f"{event['id']} 初遇、登场、见物没有按这个次序")
            early = event["inputs"]["meeting"] in EARLY
            if early and not meet < sight < seen:
                raise RuntimeError(f"{event['id']} 同来或先到应是初遇、初见、见物")
            if not early and not sight < meet:
                raise RuntimeError(f"{event['id']} 后到或伏击的初见应在初遇前面")
            if not early and "3a 初见" in labels[meet + 1 : seen]:
                raise RuntimeError(f"{event['id']} 后到或伏击的初见插进了初遇和见物中间")
            stranger = "".join(slot["text"] for slot in event["meetings"]["stranger"]["slots"])
            if "〈npc〉" in stranger:
                raise RuntimeError(f"{event['id']} 生人写进了名字占位")
    return attach_rewards(events)
