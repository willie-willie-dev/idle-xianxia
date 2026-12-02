"""按世界设定生成奇遇。

颜色、形态、性子来自目录。冻结的那一套必须和目录一致，否则生成失败。
三个境界各二十条单人、二十条双人。每一条只推这只东西自己的一下变化。

一条奇遇两层：
- 单人是一段叙述，把这只东西的习性慢慢讲出来。
- 双人在同一段叙述末尾照面。生人称「一个人」。
  认得的人才用名字。对白不拿来解释习性。

灵气的来路写在伸手之前。守正、热血、厚德做成了，才写回到你身上。
其余只剩一点。
"""

from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

from matrix_gen import NPC, WORDS, apply_substitution
from world_moments import ANCHORS, MOMENTS, PINS, STABLE

ROOT = Path(__file__).resolve().parent
WORLD_PATH = ROOT.parent / "world-gen" / "out" / "world-seed-1.json"

VOICE = (
    "奇遇从已经冻结的设定长出来。颜色、形态、性子先有，句子后写。"
    "正文像修仙小说里的人和事，不写生成用的旁白。"
    "单人是一段叙述。双人用同一段叙述讲这只东西，关系只决定末尾怎么照面。"
    "名字只放在 npc 字段。灵气的来路写在伸手之前。做成才回到你身上，没做成只剩一点。"
)
ROOT_FACE = {
    "metal": ("守正", "冷酷", "谁先看见，便谁先护着。可它若归了你，我便不让。"),
    "wood": ("传承", "侵夺", "我想让它留在这儿，日后还有人用得上。我也会现在就拿走。"),
    "water": ("包容", "沉溺", "我可以让一步，同你一起守着。可我守了太久，松手便什么也不剩。"),
    "fire": ("热血", "贪婪", "我可以同你一起护住它。我也会把整份拢到自己这边。"),
    "earth": ("厚德", "吝啬", "只取不伤它的那一点，我可以同你一起。这一点，我也不想分人。"),
}
SCAFFOLD = (
    "矛盾是",
    "矛盾在",
    "矛盾先",
    "你选择",
    "这一下成了",
    "合作是",
    "争夺是",
    "性格的两面",
    "按自己的",
    "不是同一步",
)
ROOT_ORDER = ("fire", "water", "wood", "metal", "earth")
NPC_PATH = ROOT.parent / "world-gen" / "npcs.json"

REALMS = ("炼气", "筑基", "金丹")
STAGES = ("前期", "中期", "后期")
REALM_KEY = {"炼气": "lianqi", "筑基": "zhuji", "金丹": "jindan"}
STAGE_KEY = {"前期": "qian", "中期": "zhong", "后期": "hou"}
WEEKS = {"前期": 1, "中期": 2, "后期": 3}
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
FACTORS = {
    "huge-success": 2,
    "success": 1,
    "failure": 0.5,
    "huge-failure": 0.25,
}
TIERS = ("huge-success", "success", "failure", "huge-failure")
SERVES = frozenset({"守正", "热血", "厚德"})
CAUSAL = (
    "顺着",
    "贴着",
    "渗进",
    "托起",
    "走到",
    "落在",
    "回到",
    "收成",
    "压回",
)
PILL_ID = "world-lianqi-qian-solo-mogen"
HUIQI_ID = "world-lianqi-zhong-solo-kongxin"
AIR = {
    "spirit-spring": "井气从栏缝里升上来。",
    "void-rift": "这里没有风，脚步也没有回声。",
    "wood-grove": "晨雾贴着石阶。",
    "chaos-sea": "光在乱石上对旋，看不稳。",
    "earth-field": "干土裂开一条缝，热气贴着脚面。",
    "metal-vein": "石缝里的凉气贴着指节。",
    "volcano": "热泉的气贴着脸。",
}


@dataclass(frozen=True)
class Scene:
    key: str
    spot: str
    why: str
    regard: str
    bridge: str
    earned: str
    missed: str
    recover: str
    kept: str
    lost: str
    taken: str
    rush: str
    see_extra: str
    turn_extra: str
    hand_extra: str
    see_line: str
    turn_line: str
    hand_line: str
    claim: str
    press: str
    npc_name: str
    npc_key: str
    solo_tag: str
    pair_tag: str
    slug: str = ""
    touch: int = 0


def load_world() -> dict[str, dict]:
    """目录里的设定全部可用。冻结的那一套若对不上颜色、形态、性子，生成失败。"""
    world_gen = ROOT.parent / "world-gen"
    sys.path.insert(0, str(world_gen))
    from catalog import ARTIFACTS, BEASTS, PLANTS
    from lands import LAND_BY_ID

    payload = json.loads(WORLD_PATH.read_text(encoding="utf-8"))
    frozen = {row["key"]: row for row in [*payload["plants"], *payload["beasts"], *payload["artifacts"]]}
    beings: dict[str, dict] = {}
    for setting in (*PLANTS, *BEASTS, *ARTIFACTS):
        row = {
            "key": setting.key,
            "name": setting.name,
            "color": setting.color,
            "form": setting.form,
            "nature": setting.nature,
            "landId": setting.land_id,
            "landName": LAND_BY_ID[setting.land_id].name,
        }
        src = frozen.get(setting.key)
        if src is not None:
            for field in ("name", "color", "form", "nature"):
                if row[field] != src[field]:
                    raise ValueError(f"{setting.key} 的{field}和冻结世界不一致")
            if row["landName"] != src["landName"]:
                raise ValueError(f"{setting.key} 的灵地和冻结世界不一致")
        beings[setting.key] = row
    missing = [key for key in frozen if key not in beings]
    if missing:
        raise ValueError(f"冻结世界有目录里没有的东西：{missing}")
    return beings


def _scene_from(moment: dict, stable: bool, touch: int = 0) -> Scene:
    bridge, earned, missed, npc_name, npc_key = ANCHORS[moment["key"]]
    slug = moment["key"] if stable else f"{moment['key']}-{moment['moment']}"
    return Scene(
        key=moment["key"],
        spot=moment["spot"],
        why=moment["why"],
        regard=moment["regard"],
        bridge=bridge,
        earned=earned,
        missed=missed,
        recover=moment["recover"],
        kept=moment["kept"],
        lost=moment["lost"],
        taken=moment["taken"],
        rush=moment["rush"],
        see_extra=moment["see_extra"],
        turn_extra=moment["turn_extra"],
        hand_extra=moment["hand_extra"],
        see_line=moment["see_line"],
        turn_line=moment["turn_line"],
        hand_line=moment["hand_line"],
        claim=moment["claim"],
        press=moment["press"],
        npc_name=npc_name,
        npc_key=npc_key,
        solo_tag=moment["solo_tag"],
        pair_tag=moment["pair_tag"],
        slug=slug,
        touch=touch,
    )


def _place(beings: dict[str, dict]) -> list[tuple[str, str, dict]]:
    by = {(row["key"], row["moment"]): row for row in MOMENTS}
    realms: dict[str, list] = {realm: [None] * 20 for realm in REALMS}
    used = set()
    for (realm, index), key in PINS.items():
        realms[realm][index] = by[key]
        used.add(key)
    rest = [row for row in MOMENTS if (row["key"], row["moment"]) not in used]
    buckets: dict[str, list] = defaultdict(list)
    for row in rest:
        buckets[beings[row["key"]]["landId"]].append(row)
    land_order = (
        "wood-grove",
        "spirit-spring",
        "volcano",
        "metal-vein",
        "earth-field",
        "void-rift",
        "chaos-sea",
    )
    striped: list[dict] = []
    while any(buckets.values()):
        for land in land_order:
            if buckets[land]:
                striped.append(buckets[land].pop(0))
    slots = [(realm, index) for index in range(20) for realm in REALMS if realms[realm][index] is None]
    if len(slots) != len(striped):
        raise ValueError(f"位置 {len(slots)} 和变化 {len(striped)} 对不上")
    for (realm, index), row in zip(slots, striped, strict=True):
        realms[realm][index] = row
    placed = []
    for realm in REALMS:
        for index, row in enumerate(realms[realm]):
            placed.append((realm, STAGES[index % 3], row))
    return placed


def base_gain_for(realm: str, stage: str) -> int:
    return max(1, round(THRESHOLDS[(realm, stage)] / 10))


def _gain(base: int, word: str) -> float:
    if word in SERVES:
        return base
    return max(1, round(base * 0.25))


def _seen(being: dict) -> str:
    return f"{being['name']}，{being['color']}，{being['form']}"


def npc_face(key: str) -> tuple[str, str, str]:
    rows = json.loads(NPC_PATH.read_text(encoding="utf-8"))
    row = next(item for item in rows if item["key"] == key)
    roots = row["roots"]
    best = max(ROOT_ORDER, key=lambda name: (roots[name], -ROOT_ORDER.index(name)))
    return ROOT_FACE[best]


def temper_line(scene: Scene) -> str:
    _yang, _yin, speech = npc_face(scene.npc_key)
    stake = scene.press.replace("你让不让。", "").strip()
    return f"{stake}{speech}"


def lead_of(being: dict, scene: Scene) -> str:
    return (
        f"{AIR[being['landId']]}"
        f"你在{being['landName']}的{scene.spot}停了停，{scene.why}。"
        f"你看见{being['name']}。{being['color']}，{being['form']}。"
        f"{scene.regard}"
        f"{being['nature']}"
        f"{scene.bridge}"
        "你的手抬到一半，还没有落下。"
    )


def meeting_tail(kind: str, name: str) -> str:
    return {
        "stranger": f"几步外还站着一个人，也看着{name}，一直没有出声。",
        "familiar": f"几步外是{NPC}。你认出对方来，对方只点了点头，也看着{name}。",
        "friend": f"{NPC}也在。看见是你，才松了松肩，目光仍在{name}上。",
        "sect": f"{NPC}也在。同门相见，先拱了拱手，谁也没有先碰{name}。",
        "grudge": f"{NPC}也在。〈grudge〉对方没有笑，也看着{name}。",
    }[kind]


MEETING_KINDS = ("stranger", "familiar", "friend", "sect", "grudge")


def _beat(action: str, lines: list[tuple[str, str]]) -> dict:
    return {
        "action": action,
        "lines": [{"speaker": speaker, "text": text} for speaker, text in lines],
    }


def _story_beats(being: dict, scene: Scene) -> list[dict]:
    name = being["name"]
    return [
        _beat(f"你看着{name}。{scene.see_extra}", []),
        _beat(f"你在{name}跟前没有再往前。{scene.turn_extra}", []),
        _beat(f"你的手还停在{name}上方。{scene.hand_extra}", []),
    ]


def performance_of(being: dict, scene: Scene, together: bool) -> list[dict]:
    name = being["name"]
    if not together:
        return [
            _beat(
                f"你看着{name}。{scene.see_extra}{scene.turn_extra}"
                f"你的手还停着。{scene.hand_extra}",
                [],
            )
        ]
    return _story_beats(being, scene)


def meetings_of(being: dict, scene: Scene) -> dict[str, dict]:
    name = being["name"]
    beats = _story_beats(being, scene)
    return {
        kind: {"tail": meeting_tail(kind, name), "performance": beats}
        for kind in MEETING_KINDS
    }


def _finish(text: str, word: str, tier: str, together: bool, name: str, _scene: Scene) -> str:
    if not together:
        return text
    made = FACTORS[tier] >= 1
    if word in SERVES and made:
        tail = "旁边的人也停了手。"
    elif word in SERVES:
        tail = "旁边的人却没有松手。"
    elif made:
        tail = "旁边的人让开半步。"
    else:
        tail = "旁边的人没有让。"
    return text + tail


def _outcomes(being: dict, scene: Scene, word: str, together: bool) -> dict[str, str]:
    name = being["name"]
    if word == "守正":
        raw = {
            "huge-success": f"你{scene.recover}。{scene.kept}。{scene.earned}",
            "success": f"你{scene.recover}，却没有做全。{scene.kept}。{scene.earned}",
            "failure": f"你想护住{name}，手慢了一步。{scene.lost}。{scene.missed}",
            "huge-failure": f"你一伸手，{scene.lost}。{scene.missed}",
        }
    elif word == "热血":
        raw = {
            "huge-success": f"你{scene.rush}。{scene.kept}。{scene.earned}",
            "success": f"你{scene.rush}，却没有护全。{scene.kept}。{scene.earned}",
            "failure": f"你扑向{name}，步子乱了。{scene.lost}。{scene.missed}",
            "huge-failure": f"你一扑，{scene.lost}。{scene.missed}",
        }
    elif word == "厚德":
        raw = {
            "huge-success": f"你把{name}留在原地，只取不伤它的那一点。{scene.kept}。{scene.earned}",
            "success": f"你让{name}留在原地，自己只沾到能用的一点。{scene.kept}。{scene.earned}",
            "failure": f"你想把{name}留在原地，手偏了。{scene.lost}。{scene.missed}",
            "huge-failure": f"你一让，{name}没留住。{scene.lost}。{scene.missed}",
        }
    elif word == "冷酷":
        raw = {
            "huge-success": f"你{scene.taken}。{scene.missed}",
            "success": f"你{scene.taken}，原地还留了一点。{scene.missed}",
            "failure": f"你去拿{name}，没拿稳。{scene.lost}。{scene.missed}",
            "huge-failure": f"你伸手去拿{name}的时候，{scene.lost}。{scene.missed}",
        }
    elif word == "贪婪":
        raw = {
            "huge-success": f"你把{name}整份拢进自己这边。{scene.missed}",
            "success": f"你拢住{name}的大半，其余没管。{scene.missed}",
            "failure": f"你去拢{name}，手滑了。{scene.lost}。{scene.missed}",
            "huge-failure": f"你一拢，{name}没拢住。{scene.lost}。{scene.missed}",
        }
    else:
        raise ValueError(word)
    return {
        tier: _finish(text, word, tier, together, name, scene)
        for tier, text in raw.items()
    }


def _choice(being: dict, word: str, together: bool) -> str:
    name = being["name"]
    if not together:
        return {
            "守正": f"守正。先护住{name}，你自己的事随后再管。",
            "冷酷": f"冷酷。{name}归你，它变成什么样不管。",
            "热血": f"热血。你先顾{name}这一头。",
            "贪婪": f"贪婪。{name}归你。",
            "厚德": f"厚德。{name}留在原地，你只取不伤它的一点。",
        }[word]
    return {
        "守正": f"守正。先护住{name}，谁的那一份，稍后再说。",
        "冷酷": f"冷酷。{name}归你，旁边的人让开。",
        "热血": f"热血。先护住{name}，且慢伸手。",
        "贪婪": f"贪婪。{name}归你，旁边的人要，便拿别的来换。",
        "厚德": f"厚德。{name}留在原地，只取不伤它的一点。",
    }[word]


def _event_id(realm: str, stage: str, together: bool, scene: Scene) -> str:
    company = "together" if together else "solo"
    slug = scene.slug or scene.key
    return f"world-{REALM_KEY[realm]}-{STAGE_KEY[stage]}-{company}-{slug}"


def render_one(being: dict, scene: Scene, realm: str, stage: str, together: bool) -> dict:
    name = being["name"]
    base = base_gain_for(realm, stage)
    lead = lead_of(being, scene)
    background = lead + (meeting_tail("stranger", name) if together else "")
    title = f"{scene.spot}的{name}·{scene.pair_tag if together else scene.solo_tag}"
    responses = []
    options = []
    for element, side, word in WORDS:
        texts = _outcomes(being, scene, word, together)
        gain = _gain(base, word)
        results = {
            tier: {
                "text": texts[tier],
                "cultivationFactor": FACTORS[tier],
                "cultivationGain": gain * FACTORS[tier],
            }
            for tier in TIERS
        }
        choice = _choice(being, word, together)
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
                "outcome": texts["success"],
                "cultivationGain": gain,
                "staminaCost": 10,
            }
        )
    event = {
        "id": _event_id(realm, stage, together, scene),
        "kind": "story",
        "realm": realm,
        "stage": stage,
        "title": title,
        "location": being["landName"],
        "weeks": WEEKS[stage],
        "baseGain": base,
        "text": background,
        "background": background,
        "performance": performance_of(being, scene, together),
        "responses": responses,
        "options": options,
        "together": together,
    }
    if together:
        event["lead"] = lead
        event["meetings"] = meetings_of(being, scene)
        event["npc"] = {
            "slot": NPC,
            "claim": scene.claim,
            "press": scene.press,
        }
    audit(event, being, scene, together, base)
    return apply_substitution(event)


def _audit_beats(event: dict, beats: list[dict], together: bool, name: str) -> None:
    for beat in beats:
        if "你" not in beat["action"] or name not in beat["action"]:
            raise ValueError(f"{event['id']} 有一段没有你或{name}")
        if not together and beat["lines"]:
            raise ValueError(f"{event['id']} 单人不要再拆成单句心理活动")
        for line in beat["lines"]:
            if line["speaker"] not in ("你", NPC):
                raise ValueError(f"{event['id']} 的说话人不是你或{NPC}")
            if not together and line["speaker"] != "你":
                raise ValueError(f"{event['id']} 单人自语不该有第二个人开口")


def audit(event: dict, being: dict, scene: Scene, together: bool, base: int) -> None:
    name = being["name"]
    background = event["background"]
    length = len(background)
    if not 100 <= length <= 280:
        raise ValueError(f"{event['id']} 背景 {length} 字，应在 100–280：{background}")
    for needle in (
        name,
        being["landName"],
        being["color"],
        being["form"],
        being["nature"],
        scene.spot,
        scene.why,
        scene.bridge,
        scene.regard,
    ):
        if needle not in background:
            raise ValueError(f"{event['id']} 背景缺了「{needle}」")
    bridge_at = background.index(scene.bridge)
    hand_at = background.index("你的手抬到一半")
    if hand_at <= bridge_at:
        raise ValueError(f"{event['id']} 的来路没有写在伸手之前")
    if name not in scene.bridge or "灵气" not in scene.bridge:
        raise ValueError(f"{event['id']} 的来路没有同时写上物和灵气")
    if not any(word in scene.bridge for word in CAUSAL):
        raise ValueError(f"{event['id']} 的来路没有因果")
    if "只剩一点" not in scene.missed or scene.earned in scene.missed:
        raise ValueError(f"{event['id']} 的没做成写串了")
    if "灵气" not in scene.earned or scene.missed in scene.earned:
        raise ValueError(f"{event['id']} 的做成写串了")
    facing = json.dumps(
        {
            key: event[key]
            for key in ("title", "text", "background", "lead", "performance", "meetings", "responses", "options")
            if key in event
        },
        ensure_ascii=False,
    )
    for phrase in SCAFFOLD:
        if phrase in facing:
            raise ValueError(f"{event['id']} 的正文露出了生成用语「{phrase}」")
    catalog = json.loads(NPC_PATH.read_text(encoding="utf-8"))
    for person in catalog:
        if person["name"] in facing:
            raise ValueError(f"{event['id']} 的正文写进了{person['name']}")
    if together:
        meetings = event.get("meetings") or {}
        if tuple(meetings) != MEETING_KINDS:
            raise ValueError(f"{event['id']} 的关系出场不齐")
        if not background.endswith(meeting_tail("stranger", name)):
            raise ValueError(f"{event['id']} 的缺省背景不是生人")
        if NPC in background or NPC in json.dumps(event["performance"], ensure_ascii=False):
            raise ValueError(f"{event['id']} 生人的叙述里写了名字占位")
        for kind in ("familiar", "friend", "sect", "grudge"):
            if NPC not in meetings[kind]["tail"]:
                raise ValueError(f"{event['id']} 的{kind}照面没有名字占位")
    else:
        if NPC in facing or "「" in facing or "你说" in facing:
            raise ValueError(f"{event['id']} 是单人事件，却写成了对人说话")
    performances = [event["performance"]]
    if together:
        performances = [item["performance"] for item in event["meetings"].values()]
    for beats in performances:
        played = json.dumps(beats, ensure_ascii=False)
        if together:
            if len(beats) != 3:
                raise ValueError(f"{event['id']} 双人不是三段")
            if any(beat["lines"] for beat in beats):
                raise ValueError(f"{event['id']} 习性不该再用对白解释")
        elif len(beats) != 1:
            raise ValueError(f"{event['id']} 单人应收成一段")
        _audit_beats(event, beats, together, name)
    if together:
        grudge = json.dumps(event["meetings"]["grudge"], ensure_ascii=False)
        if "〈grudge〉" not in grudge:
            raise ValueError(f"{event['id']} 的仇人出场没有旧账")
        for kind in MEETING_KINDS:
            if kind != "grudge" and "〈grudge〉" in json.dumps(event["meetings"][kind], ensure_ascii=False):
                raise ValueError(f"{event['id']} 的{kind}出场写进了旧账")
    if len(event["options"]) != 5:
        raise ValueError(f"{event['id']} 选择不是五种走向")
    for option, response in zip(event["options"], event["responses"], strict=True):
        if response["word"] not in option["text"] or name not in option["text"]:
            raise ValueError(f"{event['id']} 的{response['word']}选项没同时写上词和物")
        gain = _gain(base, response["word"])
        if option["cultivationGain"] != gain:
            raise ValueError(f"{event['id']} 的{response['word']}修为没有跟着来路走")
        for tier, result in response["results"].items():
            if name not in result["text"] or "灵气" not in result["text"]:
                raise ValueError(f"{event['id']} {response['word']}·{tier} 没写到物或灵气")
            done = response["word"] in SERVES and FACTORS[tier] >= 1
            if done:
                if scene.earned not in result["text"] or "只剩一点" in result["text"]:
                    raise ValueError(f"{event['id']} {response['word']}·{tier} 的正文不是做成")
            elif scene.missed not in result["text"] or scene.earned in result["text"]:
                raise ValueError(f"{event['id']} {response['word']}·{tier} 的正文不是没做成")
            if result["cultivationGain"] != gain * FACTORS[tier]:
                raise ValueError(f"{event['id']} {response['word']}·{tier} 的灵气没有跟着正文走")


def assemble() -> list[dict]:
    beings = load_world()
    events: list[dict] = []
    order = {(row["key"], row["moment"]): index for index, row in enumerate(MOMENTS)}
    for realm, stage, row in _place(beings):
        stable = (row["key"], row["moment"]) in STABLE
        scene = _scene_from(row, stable, order[(row["key"], row["moment"])] % 3)
        being = beings[row["key"]]
        events.append(render_one(being, scene, realm, stage, False))
        events.append(render_one(being, scene, realm, stage, True))
    backgrounds = [event["background"] for event in events]
    if len(backgrounds) != len(set(backgrounds)):
        raise ValueError("不同的变化写出了同一段背景")
    for key, anchor in ANCHORS.items():
        if not any(anchor[0] in event["background"] for event in events):
            raise ValueError(f"{key} 的来路没有写进任何一条")
    counts: dict[tuple[str, bool], int] = {}
    covered: set[tuple[str, str]] = set()
    stage_counts: dict[tuple[str, str], int] = Counter()
    for event in events:
        counts[(event["realm"], event["together"])] = counts.get((event["realm"], event["together"]), 0) + 1
        if not event["together"]:
            covered.add((event["realm"], event["stage"]))
            stage_counts[(event["realm"], event["stage"])] += 1
    for realm in REALMS:
        if counts.get((realm, False)) != 20 or counts.get((realm, True)) != 20:
            raise ValueError(f"{realm} 的单人/多人不是各 20：{counts}")
        if stage_counts[(realm, "前期")] != 7 or stage_counts[(realm, "中期")] != 7 or stage_counts[(realm, "后期")] != 6:
            raise ValueError(f"{realm} 的阶位不是 7/7/6：{stage_counts}")
    for realm in REALMS:
        for stage in STAGES:
            if (realm, stage) not in covered:
                raise ValueError(f"{realm}·{stage} 没有单人奇遇")
    if not any(event["id"] == PILL_ID for event in events):
        raise ValueError(f"没有破境丹那条：{PILL_ID}")
    if not any(event["id"] == HUIQI_ID for event in events):
        raise ValueError(f"没有回气丹那条：{HUIQI_ID}")
    return attach_rewards(events)


def attach_rewards(events: list[dict]) -> list[dict]:
    """炼气每条都掉本境功法。筑基、金丹各留两条单人。破境丹、回气丹各挂一条炼气单人。"""
    for event in events:
        if event["realm"] == "炼气":
            for option in event["options"]:
                option["grants"] = ["@realm"]
        if event["id"] == PILL_ID:
            event["options"][1]["itemGrants"] = ["pojing-dan", "pojing-dan"]
        if event["id"] == HUIQI_ID:
            event["options"][0]["itemGrants"] = ["huiqi-dan"]
    for realm in ("筑基", "金丹"):
        solos = [event for event in events if event["realm"] == realm and event.get("together") is not True]
        for event in solos[:2]:
            for option in event["options"]:
                option["grants"] = ["@realm"]
    return events
