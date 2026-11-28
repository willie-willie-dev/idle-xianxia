#!/usr/bin/env python3
"""清空并重写历练事件，同时重写前后相接的故事线。

一次运行写出两份数据：
- out/lianxi-100.json：约 100 条历练（奇遇 + 日常），正文 100–200 字
- out/storyline-chains.json：三条叙事链，每条 12 拍，prevId / nextId 串成一线

旧的手册、分层 99、阴面 99 不再进入历练池。游戏从这两份文件读取。
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"

REALMS = ("炼气", "筑基", "金丹")
STAGES = ("前期", "中期", "后期")
STAGE_KEY = {"前期": "1", "中期": "2", "后期": "3"}
REALM_KEY = {"炼气": "lianqi", "筑基": "zhuji", "金丹": "jindan"}

# 与分层生成器同一套境界阈值，选项修为按阈值的一成上下浮动。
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

YIN_GATES = (
    {"element": "fire", "side": "yin", "min": 1, "word": "贪婪"},
    {"element": "water", "side": "yin", "min": 1, "word": "沉溺"},
    {"element": "wood", "side": "yin", "min": 1, "word": "侵夺"},
    {"element": "metal", "side": "yin", "min": 1, "word": "冷酷"},
    {"element": "earth", "side": "yin", "min": 1, "word": "吝啬"},
)

PLOT_TYPES = (
    "开头",
    "矛盾起点",
    "主角成长",
    "伏笔",
    "铺垫",
    "转折",
    "低谷",
    "机缘",
    "抉择",
    "矛盾爆发",
    "收束",
    "余波",
)

ENTITIES = (
    {"id": "treasure-a", "name": "宝物甲", "form": "玉简"},
    {"id": "treasure-b", "name": "宝物乙", "form": "铜镜"},
    {"id": "treasure-c", "name": "宝物丙", "form": "残剑"},
)

SCENES = (
    "晨雾贴着石阶往下淌，苔又湿又滑，竹篓一下一下磕着膝侧。",
    "洞外的风把松针扫过门槛，火塘只剩一点红，你把灰拨开才看见底下的炭。",
    "溪水比昨日浅了一指，石头露出来，缝里还卡着没冲走的草根。",
    "集市刚散，摊位只剩几根竹竿，地上的药渣被踩得发黑。",
    "夜巡走到半山，灯笼里的油快尽了，光只够照见脚下三步。",
    "经阁的窗没关严，风把没干的墨吹出一道淡痕，纸边微微翘起。",
    "药圃的土还是热的，你蹲下去，指节陷进泥里，闻到一股生涩的青气。",
    "山门的石锁生了锈，你试着推了一下，门轴发出很沉的一声。",
)


def fit(text: str, lo: int = 100, hi: int = 200) -> str:
    """把正文收到 100–200 字。先补一句收束，过长则在句号处截断。"""
    pads = (
        "你把这件事在心里又过了一遍，确认没有漏掉该记住的细节。",
        "呼吸慢慢平下来，衣襟上的潮气还没散。",
        "你这才抬脚，沿着来时的路往回走。",
    )
    body = text.strip()
    index = 0
    while len(body) < lo and index < len(pads):
        body += pads[index]
        index += 1
    if len(body) > hi:
        cut = body.rfind("。", lo - 1, hi)
        if cut < lo - 1:
            raise SystemExit(f"无法在范围内截断（{len(body)}）：{body[:40]}")
        body = body[: cut + 1]
    if not lo <= len(body) <= hi:
        raise SystemExit(f"正文长度 {len(body)} 不在 {lo}–{hi}：{body}")
    return body


def scene_text(realm: str, stage: str, title: str, nth: int) -> str:
    detail = SCENES[nth % len(SCENES)]
    core = (
        f"你在{realm}{stage}遇上「{title}」。{detail}"
        "你没有急着动手，先把四周看清楚：哪块石头是松的，哪处灵气是热的，哪条路还能退回去。"
        "这件事挡在今日的路上，绕开也还是要回来面对，袖口很快沾上潮气。"
    )
    return fit(core)


def outcome_text(choice: str, result: str) -> str:
    return fit(
        f"你选了「{choice}」。{result}"
        "余温还停在指节上，要等你走回原来的路上，这件事才会慢慢淡下去，留下一点能记住的痕迹。",
        lo=40,
        hi=200,
    )


def base_gain(realm: str, stage: str) -> int:
    return max(1, round(THRESHOLDS[(realm, stage)] / 10))


def light_gain(gain: int) -> int:
    return max(1, round(gain * 0.7))


def plain_options(realm: str, stage: str, title: str, grant: str | None = None) -> list[dict]:
    gain = base_gain(realm, stage)
    light = light_gain(gain)
    hold = max(1, gain - 2)
    first: dict = {
        "text": "仔细做完，不留尾巴",
        "cultivationGain": gain,
        "outcome": outcome_text("仔细做完", f"「{title}」被你收得干净，经脉里多了一丝温热。"),
    }
    if grant is not None:
        first["grants"] = ["@realm"]
    return [
        first,
        {
            "text": "只做该做的那一部分",
            "cultivationGain": light,
            "outcome": outcome_text("只做一部分", f"「{title}」你点到为止，剩下的留给明日。"),
        },
        {
            "text": "记下经过，先退开",
            "cultivationGain": hold,
            "plotFlag": f"记下{title}",
            "outcome": outcome_text("先退开", f"「{title}」的经过被你按原样记下，人先离开了现场。"),
        },
    ]


def event(
    event_id: str,
    kind: str,
    realm: str,
    stage: str,
    title: str,
    nth: int,
    options: list[dict] | None = None,
    gate: dict | None = None,
    days: int | None = None,
) -> dict:
    body = {
        "id": event_id,
        "kind": kind,
        "realm": realm,
        "stage": stage,
        "title": title,
        "text": scene_text(realm, stage, title, nth),
        "options": options if options is not None else plain_options(realm, stage, title),
    }
    if gate is not None:
        body["gate"] = {key: gate[key] for key in ("element", "side", "min")}
    if days is not None:
        body["days"] = days
    return body


def anchor_lianqi_01() -> dict:
    """山道拾遗：可重复的日常。三选项都掉一本本境功法，第一项修为 8、体力 10。"""
    return {
        "id": "lianqi-01",
        "kind": "daily",
        "realm": "炼气",
        "stage": "前期",
        "title": "山道拾遗",
        "text": fit(
            "你在炼气前期的山道上捡到一枚温热的玉简，边缘还沾着没干的露。"
            "道旁的松针被踩得发亮，像有人刚从这里离开，又像只是风把路压平。"
            "玉简贴着掌心轻轻跳，里面的字还没有展开，可你已经听得见一段木行口诀在轻轻敲。"
            "山风把衣襟掀起来，你站在原地，得决定这东西是看、是收，还是放回去。"
        ),
        "options": [
            {
                "text": "就地以神识探入",
                "cultivationGain": 8,
                "grants": ["@realm"],
                "staminaCost": 10,
                "outcome": outcome_text(
                    "就地以神识探入",
                    "神识没入玉简，一段本境功法在识海里自己铺开，你跪在石上把字记完。",
                ),
            },
            {
                "text": "收入袖中，回洞府再看",
                "cultivationGain": 5,
                "grants": ["@realm"],
                "plotFlag": "藏玉简",
                "outcome": outcome_text(
                    "收入袖中",
                    "玉简在袖里一直温着，回到洞府你才把它展开，本境功法的字一行行清楚起来。",
                ),
            },
            {
                "text": "放回原处，只当未见",
                "cultivationGain": 6,
                "grants": ["@realm"],
                "plotFlag": "不取遗物",
                "outcome": outcome_text(
                    "放回原处",
                    "你把玉简按回松针下，可那几句口诀已经在离开之前自己钻进识海，本境功法还是留下了。",
                ),
            },
        ],
    }


def anchor_lianqi_03() -> dict:
    """溪畔灵鲤：第一项放生，修为 10，破境丹两枚。"""
    return {
        "id": "lianqi-03",
        "kind": "story",
        "realm": "炼气",
        "stage": "前期",
        "title": "溪畔灵鲤",
        "text": fit(
            "溪水在炼气前期的山坳里转了一个弯，一条通身淡金的灵鲤搁在浅滩上，鳃还在一下一下地开合。"
            "它并不逃，只把眼睛转向你，像是把这件事交到你手里。"
            "岸边的草被水浸软了，你蹲下去，掌心能感到它身上那一点没散的灵气。"
            "放它、炼它，或只是看着，这一下会跟着你很久。"
        ),
        "options": [
            {
                "text": "捧回溪中放走",
                "cultivationGain": 10,
                "plotFlag": "放生灵鲤",
                "itemGrants": ["pojing-dan", "pojing-dan"],
                "outcome": outcome_text(
                    "捧回溪中放走",
                    "灵鲤入水的瞬间尾鳍扫过你的腕，两枚破境丹从溅起的水里落到掌心。",
                ),
            },
            {
                "text": "带回洞府炼药",
                "cultivationGain": 12,
                "plotFlag": "伤生灵",
                "staminaCost": 15,
                "outcome": outcome_text(
                    "带回洞府炼药",
                    "药炉烧到后半夜，灵鲤化进汤里，修为涨得发烫，你却一夜没能把那双眼忘掉。",
                ),
            },
            {
                "text": "留在原地，看它自去",
                "cultivationGain": 5,
                "outcome": outcome_text(
                    "留在原地",
                    "你没有伸手。潮水后来自己把它托走，浅滩上只剩一个慢慢合上的窝。",
                ),
            },
        ],
    }


def anchor_zhuji_01() -> dict:
    gain = base_gain("筑基", "前期")
    return event(
        "zhuji-01",
        "story",
        "筑基",
        "前期",
        "洞府灵脉",
        3,
        options=[
            {
                "text": "布一座聚灵阵，就此闭关",
                "cultivationGain": gain,
                "grants": ["@realm"],
                "outcome": outcome_text(
                    "布阵闭关",
                    "灵脉的热挤进阵里，一段本境功法在耳鸣中一句句清楚，出关时指尖还留着烫。",
                ),
            },
            {
                "text": "封了洞府，继续云游",
                "cultivationGain": light_gain(gain),
                "plotFlag": "云游",
                "outcome": outcome_text("继续云游", "你封上洞门，把那条灵脉留在山里，自己先去了别处。"),
            },
        ],
    )


def anchor_jindan_01() -> dict:
    gain = base_gain("金丹", "前期")
    return event(
        "jindan-01",
        "story",
        "金丹",
        "前期",
        "金丹初转",
        5,
        options=[
            {
                "text": "以识海温养，一坐三日",
                "cultivationGain": gain,
                "grants": ["@realm"],
                "outcome": outcome_text(
                    "识海温养",
                    "金丹转得很慢，一段本境功法在温养里自己清晰起来，洞府安静得像石磨停住。",
                ),
            },
            {
                "text": "以剑意淬炼，逼它再快一分",
                "cultivationGain": light_gain(gain),
                "plotFlag": "淬丹",
                "outcome": outcome_text("剑意淬炼", "你用剑意逼那颗金丹再快一分，洞府的灵气跟着晃了一圈。"),
            },
        ],
    )


def anchor_jindan_04() -> dict:
    gain = base_gain("金丹", "中期")
    return event(
        "jindan-04",
        "story",
        "金丹",
        "中期",
        "三宗会盟",
        6,
        options=[
            {
                "text": "赴盟，看看他们图什么",
                "cultivationGain": gain,
                "plotFlag": "入盟",
                "itemGrants": ["pojing-dan"],
                "outcome": outcome_text(
                    "赴盟",
                    "席上三宗把秘境的名额推到你面前，散场时袖里多了一枚破境丹，名字已被写进簿子。",
                ),
            },
            {
                "text": "婉拒，闭门炼剑",
                "cultivationGain": light_gain(gain),
                "plotFlag": "闭门",
                "outcome": outcome_text("闭门炼剑", "请柬被你压在剑匣下，洞门关上之后，外面的人再也没能把你请出去。"),
            },
        ],
    )


STORY_TITLES = (
    "松下听风",
    "废阵残纹",
    "夜雨问道",
    "石室旧籍",
    "渡口茶摊",
    "兽径迷雾",
    "钟声未绝",
    "药炉将熄",
)
DAILY_TITLES = (
    "山坡采药",
    "涧边挑水",
    "山门守夜",
    "坊市赶集",
    "洞府洒扫",
    "经阁抄页",
    "药圃除草",
)


def build_events() -> list[dict]:
    stories: list[dict] = []
    dailies: list[dict] = []
    nth = 0
    grant_left = {"houtu": "筑基", "xuanshui": "金丹"}
    for realm in REALMS:
        for stage in STAGES:
            prefix = REALM_KEY[realm]
            # 炼气前期奇遇 3 条。山道拾遗改成日常，不占奇遇名额。5 条时种子对 5 取模会恒定。
            story_count = 3 if (realm, stage) == ("炼气", "前期") else 4
            placed: list[dict] = []
            if (realm, stage) == ("炼气", "前期"):
                placed.append(anchor_lianqi_03())
                placed.append(
                    event("lianqi-02", "story", realm, stage, "松风残页", nth)
                )
                nth += 1
            if (realm, stage) == ("筑基", "前期"):
                placed.append(anchor_zhuji_01())
            if (realm, stage) == ("金丹", "前期"):
                placed.append(anchor_jindan_01())
            if (realm, stage) == ("金丹", "中期"):
                placed.append(anchor_jindan_04())
            while len(placed) < story_count:
                index = len(placed) + 1
                title = STORY_TITLES[(nth + index) % len(STORY_TITLES)]
                grant = None
                if grant_left.get("houtu") == realm and stage == "中期" and grant is None:
                    grant = "@realm"
                    grant_left.pop("houtu")
                elif grant_left.get("xuanshui") == realm and stage == "后期":
                    grant = "@realm"
                    grant_left.pop("xuanshui")
                placed.append(
                    event(
                        f"{prefix}-{STAGE_KEY[stage]}{index:02d}",
                        "story",
                        realm,
                        stage,
                        title,
                        nth,
                        options=plain_options(realm, stage, title, grant),
                    )
                )
                nth += 1
            stories.extend(placed)

            if (realm, stage) == ("炼气", "前期"):
                dailies.append(anchor_lianqi_01())
                dailies.append(
                    event("daily-lianqi-1-08", "daily", realm, stage, "溪边洗砚", nth)
                )
                nth += 1

            for index, title in enumerate(DAILY_TITLES, start=1):
                if index == 1 and (realm, stage) == ("炼气", "前期"):
                    pill = plain_options(realm, stage, title)
                    pill[0]["itemGrants"] = ["huiqi-dan"]
                    dailies.append(
                        event(
                            "daily-lianqi-01",
                            "daily",
                            realm,
                            stage,
                            title,
                            nth,
                            options=pill,
                        )
                    )
                elif index == 7:
                    gate = YIN_GATES[(REALMS.index(realm) * 3 + STAGES.index(stage)) % len(YIN_GATES)]
                    yin_id = (
                        "yin-tier-lianqi-1-01"
                        if (realm, stage) == ("炼气", "前期")
                        else f"yin-tier-{prefix}-{STAGE_KEY[stage]}-{index:02d}"
                    )
                    dailies.append(
                        event(
                            yin_id,
                            "daily",
                            realm,
                            stage,
                            f"{title}·{gate['word']}",
                            nth,
                            gate=gate,
                        )
                    )
                else:
                    dailies.append(
                        event(
                            f"daily-{prefix}-{STAGE_KEY[stage]}-{index:02d}",
                            "daily",
                            realm,
                            stage,
                            title,
                            nth,
                        )
                    )
                nth += 1
    if grant_left:
        raise SystemExit(f"功法没有落地：{grant_left}")
    events = stories + dailies
    grant_lianqi(events)
    assign_weeks(events)
    assign_locations(events)
    return events


def grant_lianqi(events: list[dict]) -> None:
    """炼气每条历练的每个选项都掉一本本境功法。

    奇遇优先。掉落如果只写在一条日常上，没做完的奇遇会把功法挡住。
    """
    for event in events:
        if event.get("realm") != "炼气":
            continue
        for option in event.get("options") or []:
            if isinstance(option, dict) and not option.get("grants"):
                option["grants"] = ["@realm"]


LANDS = ("金脉", "青林", "灵泉", "火山", "厚土", "空寂", "混沌")


def assign_locations(events: list[dict]) -> None:
    """每条历练自己的灵地。同一境界、阶位、类别里按顺序轮流铺开，七块地都会出现。"""
    groups: dict[tuple[str, str, str], list[dict]] = {}
    for item in events:
        key = (item["kind"], item["realm"], item["stage"])
        groups.setdefault(key, []).append(item)
    seen: set[str] = set()
    for group in groups.values():
        for index, item in enumerate(group):
            name = LANDS[index % len(LANDS)]
            item["location"] = name
            seen.add(name)
    if seen != set(LANDS):
        raise SystemExit(f"灵地没有铺满：{sorted(seen)}")


def assign_weeks(events: list[dict]) -> None:
    """每条历练自己的周数，只取 1、2、3。用 id 铺开，三次运行结果相同。"""
    seen: set[int] = set()
    for item in events:
        item.pop("days", None)
        weeks = (sum(ord(char) for char in item["id"]) % 3) + 1
        item["weeks"] = weeks
        seen.add(weeks)
    if seen != {1, 2, 3}:
        raise SystemExit(f"周数没有铺满 1、2、3：{sorted(seen)}")


CHAIN_AIR = (
    "风从石缝里挤出来，把灰吹到衣襟上。你把呼吸放慢，先记住这一拍站在哪里，再把下一步的落脚处看清楚。"
    "这条线还没有断，它只是顺着前后的关系往下走，前一拍留下的热还在，后一拍已经能望见轮廓。"
)

CHAIN_LINES = {
    "开头": "你在{world}里第一次看清{treasure}，它以{form}的样子躺在尘土上，像是专门等{who}走进来。" + CHAIN_AIR,
    "矛盾起点": "有人比{who}更早伸手，{treasure}的{form}在两股灵气之间轻轻一颤，争抢从这一下开始。" + CHAIN_AIR,
    "主角成长": "{who}把{form}里的字一寸寸读进去，修为 {cultivation} 在这一拍里被这件事托住，人比进来时稳了一分。" + CHAIN_AIR,
    "伏笔": "{form}的背面还有一行被磨浅的字，{who}当时没读完，{treasure}却像把后话先埋进了{world}。" + CHAIN_AIR,
    "铺垫": "你沿着{world}的旧路又走了一遍，{treasure}的{form}在袖里发温，每一步都像在给后面的冲突垫石头。" + CHAIN_AIR,
    "转折": "局面在{world}的中段翻过来，{who}手里的{form}不再只是{treasure}，它开始反过来选人。" + CHAIN_AIR,
    "低谷": "{who}在{world}里失了先手，{form}脱手落进尘里，{treasure}的光暗了一瞬，退路也被人堵住。" + CHAIN_AIR,
    "机缘": "尘土裂开一条缝，{form}自己滚回{who}掌心，{treasure}把一段没人教过的用法在这一拍里亮出来。" + CHAIN_AIR,
    "抉择": "{who}必须在{world}里选定：把{treasure}的{form}交给对面，或是把它留在自己这一边，没有第三条路。" + CHAIN_AIR,
    "矛盾爆发": "两边同时动手，{form}在半空裂开一道光，{treasure}的争夺在{world}里响成一声，谁也没法再装作无关。" + CHAIN_AIR,
    "收束": "争抢停下来的时候，{treasure}的{form}归于{who}，{world}重新安静，这一条线在这里合上。" + CHAIN_AIR,
    "余波": "{who}离开{world}之后，{form}还是温的。{treasure}的事已经结束，可它留下的那一点热还跟在袖里。" + CHAIN_AIR,
}


def build_chains() -> dict:
    sequences = []
    for entity in ENTITIES:
        beats = []
        ids = [
            f"争夺宝物:{entity['id']}:{plot}"
            for plot in PLOT_TYPES
        ]
        for index, plot in enumerate(PLOT_TYPES):
            beats.append(
                {
                    "id": ids[index],
                    "plotType": plot,
                    "prevId": ids[index - 1] if index > 0 else None,
                    "nextId": ids[index + 1] if index + 1 < len(ids) else None,
                    "text": CHAIN_LINES[plot],
                }
            )
        sequences.append(
            {
                "id": f"chain-{entity['id']}",
                "templateId": "争夺宝物",
                "worldId": "treasure-vault",
                "worldName": "夺宝",
                "entityId": entity["id"],
                "entityName": entity["name"],
                "form": entity["form"],
                "beats": beats,
            }
        )
    return {"sequences": sequences}


def check_chains(payload: dict) -> None:
    sample = {"who": "浮生", "world": "夺宝", "cultivation": "12"}
    long = {"who": "沈青云鹤子", "world": "夺宝", "cultivation": "10000"}
    for sequence in payload["sequences"]:
        beats = sequence["beats"]
        if [beat["plotType"] for beat in beats] != list(PLOT_TYPES):
            raise SystemExit(f"{sequence['id']} 情节顺序不对")
        for index, beat in enumerate(beats):
            prev_id = beats[index - 1]["id"] if index else None
            next_id = beats[index + 1]["id"] if index + 1 < len(beats) else None
            if beat["prevId"] != prev_id or beat["nextId"] != next_id:
                raise SystemExit(f"{beat['id']} 前后链断开")
            for params in (
                {**sample, "treasure": sequence["entityName"], "form": sequence["form"]},
                {**long, "treasure": sequence["entityName"], "form": sequence["form"]},
            ):
                filled = beat["text"].format(**params)
                if not 100 <= len(filled) <= 200:
                    raise SystemExit(
                        f"{beat['id']} 填充后 {len(filled)} 字，不在 100–200：{filled}"
                    )


def check_events(events: list[dict]) -> None:
    if len(events) != 100:
        raise SystemExit(f"历练应为 100 条，实际 {len(events)}")
    ids = [item["id"] for item in events]
    if len(ids) != len(set(ids)):
        raise SystemExit("事件 id 重复")
    texts = []
    for item in events:
        text = item["text"]
        texts.append(text)
        if not 100 <= len(text) <= 200:
            raise SystemExit(f"{item['id']} 正文 {len(text)} 字")
        outcomes = [option["outcome"] for option in item["options"]]
        if len(outcomes) != len(set(outcomes)):
            raise SystemExit(f"{item['id']} 选项结果重复")
        for option in item["options"]:
            if len(option["outcome"].strip()) < 20:
                raise SystemExit(f"{item['id']} 结果过短")
        if "cultivationGain" not in option and "plotFlag" not in option:
            raise SystemExit(f"{item['id']} 选项没有回报")
        if item.get("weeks") not in (1, 2, 3):
            raise SystemExit(f"{item['id']} 周数必须是 1、2 或 3")
        if item.get("location") not in LANDS:
            raise SystemExit(f"{item['id']} 灵地必须是七块之一")
    if len(texts) != len(set(texts)):
        raise SystemExit("正文有重复")


def main() -> None:
    events = build_events()
    check_events(events)
    chains = build_chains()
    check_chains(chains)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "lianxi-100.json").write_text(
        json.dumps(events, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (OUT / "storyline-chains.json").write_text(
        json.dumps(chains, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    lengths = [len(item["text"]) for item in events]
    print(f"历练 {len(events)} 条，正文 {min(lengths)}–{max(lengths)} 字")
    print(f"故事线 {len(chains['sequences'])} 条")
    for sequence in chains["sequences"]:
        names = " → ".join(beat["plotType"] for beat in sequence["beats"])
        print(f"  {sequence['id']} {sequence['entityName']}（{sequence['form']}）：{names}")


if __name__ == "__main__":
    main()
