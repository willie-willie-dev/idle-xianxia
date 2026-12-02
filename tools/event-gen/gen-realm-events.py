#!/usr/bin/env python3
"""按三层标准重写历练池。

每个境界 100 条：40 条奇遇，60 条日常。
一条事件分三层：
1. 背景。地点、人和这份东西为什么不够分。
2. 主角出演。四段，每段都有玩家的行动，以及玩家说出口的话。
3. 性格结果。守正、冷酷、热血、贪婪、厚德五种应对，每种四档检定。

另外重写 30 条多人历练，每种境界 10 条，不计入上面的 100。
不改故事线链条。
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
LIANXI = OUT / "lianxi-300.json"
TOGETHER = OUT / "together-30.json"

REALMS = ("炼气", "筑基", "金丹")
STAGES = ("前期", "中期", "后期")
STAGE_KEY = {"前期": "1", "中期": "2", "后期": "3"}
REALM_KEY = {"炼气": "lianqi", "筑基": "zhuji", "金丹": "jindan"}
LANDS = ("金脉", "青林", "灵泉", "火山", "厚土", "空寂", "混沌")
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
TIERS = ("huge-success", "success", "failure", "huge-failure")
FACTORS = {"huge-success": 2, "success": 1, "failure": 0.5, "huge-failure": 0.25}
WORDS = (
    ("metal", "yang", "守正"),
    ("metal", "yin", "冷酷"),
    ("fire", "yang", "热血"),
    ("fire", "yin", "贪婪"),
    ("earth", "yang", "厚德"),
)
YIN_GATES = (
    {"element": "fire", "side": "yin", "min": 1, "word": "贪婪"},
    {"element": "water", "side": "yin", "min": 1, "word": "沉溺"},
    {"element": "wood", "side": "yin", "min": 1, "word": "侵夺"},
    {"element": "metal", "side": "yin", "min": 1, "word": "冷酷"},
    {"element": "earth", "side": "yin", "min": 1, "word": "吝啬"},
)

PLACES = (
    "石坡", "井栏", "夜课灯下", "竹桥头", "药灶前", "山门檐下", "溪石边", "柴棚里",
    "石阶上", "药筐旁", "洗砚石", "更楼下", "茶摊边", "药畦头", "后门", "石隙",
    "竹影里", "渡口", "仓角", "钟楼底", "伙房外", "马厩边", "菜窖口", "晒场", "山神龛",
)
THINGS = {
    "炼气": ("止血草", "残页", "灯油", "空桶"),
    "筑基": ("灵脉石", "断阵纹", "剑穗", "丹渣"),
    "金丹": ("剑意碎片", "宗门印", "秘境帖", "残剑铭"),
}
THIRDS = (
    ("灵狐", "它", "它腿上的血就止不住"),
    ("杂役", "他", "他今晚的差就交不上"),
    ("长明灯", "它", "灯一灭，夜里的路就断了"),
    ("药苗", "它", "这一畦一夜就蔫"),
    ("灵鹤", "它", "它翅膀上的伤会再裂开"),
    ("童子", "他", "他交不出师门要的东西"),
    ("阵眼", "它", "阵再漏，洞府就守不住"),
    ("伤者", "他", "伤口还在往外渗"),
)
CLAIMS = (
    "这是我先看见的",
    "我要拿去交差",
    "我拿它去换一本功法",
    "我自己的人也在等它",
    "名册上写的是我的份",
)
ERRANDS = (
    "把师门今晚点名的东西取回去",
    "兑现你昨夜答应的那一桩",
    "在更鼓响之前交上一份",
    "替受伤的人补上这一份",
)
NAMES = (
    "陈柿", "周晚", "宋禾", "许岚", "江芥", "沈砧", "顾蒲", "叶小满", "秦桑", "裴渡",
    "罗井", "唐柿", "方糯", "程野", "韩露", "白樵", "孟洄", "谢晚晴", "陆沉", "姚青",
    "冯纸", "曹栗", "丁石", "潘灯", "任舟", "魏苔", "蒋禾", "蔡霜", "范土", "侯剑",
    "钟藜", "石南", "梁秋", "温釜", "倪芒", "邵棠", "金砾", "柏舟", "米泉", "祁松",
)


def base_gain(realm: str, stage: str) -> int:
    return max(1, round(THRESHOLDS[(realm, stage)] / 10))


def beat(action: str, lines: list[tuple[str, str]]) -> dict:
    return {
        "action": action,
        "lines": [{"speaker": speaker, "text": text} for speaker, text in lines],
    }


def tier_results(realm_title: str, npc: str, thing: str, third: str, word: str) -> dict[str, str]:
    """五种性格各四档。句子里带上标题，保证整池不撞车。"""
    bank = {
        "守正": {
            "huge-success": f"你把{npc}的手从{thing}上拨开，先递给{third}。你说：「先来后到我认。可这一头正缺它，先给。你的份，我随后补。」「{realm_title}」到这里，血和争执都停住了。",
            "success": f"你按住{thing}，分出一半给{third}，另一半还留在原处。你说：「一半救急，一半归你。缺的我下山再补。」{npc}哼了一声，没有再抢。「{realm_title}」就这样分完。",
            "failure": f"你说伤者优先的时候手慢了一步。{npc}把{thing}整份拽起，{third}只沾到一点。你这一趟约定没人认。「{realm_title}」只剩半截。",
            "huge-failure": f"你话音未落，{npc}已经把{thing}拿走，肩头把你顶开。{third}还在原处。你喊他回来，他头也不回。「{realm_title}」你空手站着。",
        },
        "冷酷": {
            "huge-success": f"你看着{npc}的眼睛，说：「让开。{thing}我拿走。谁再出声，谁就吃亏。」他的手松开了。你收起{thing}，{third}不敢靠近。「{realm_title}」按你的话收场。",
            "success": f"你一声不吭把{thing}从{npc}指间抽出来，收进自己这边。他骂了一句，到底没扑上来。「{realm_title}」你拿到了，{third}没有。",
            "failure": f"你冷着脸去夺{thing}，{npc}早防着，两人抢得{thing}裂开一角。你这一吓没吓住。「{realm_title}」谁也没完整拿走。",
            "huge-failure": f"你刚说让开，{npc}先动手，{thing}被他夺走，你的篓也被踢翻。「{realm_title}」你跪在湿土上，什么都没留下。",
        },
        "热血": {
            "huge-success": f"你侧身挡在{third}前面，把{thing}按进它要用的地方。你说：「先救人。{npc}，你的份我担。」这一挡挡住了。「{realm_title}」当场止住。",
            "success": f"你抢在{npc}前面按住{thing}，分给{third}最急的那一点，自己的手被刮破了。你说：「划到我，不算完。」「{realm_title}」算你拦住了。",
            "failure": f"你冲得太快，{thing}在你和{npc}手里断开。{third}只接到碎片。你说再来一次，已经没有第二次。「{realm_title}」热血用错了地方。",
            "huge-failure": f"你挡上去的时候脚下一滑，{npc}和{thing}一起从你臂弯里过去。{third}没护住，你自己也摔了。「{realm_title}」两头都空。",
        },
        "贪婪": {
            "huge-success": f"你先把{thing}拢进袖里，才对{npc}说：「归我。你要，拿别的来换。」他权衡了一下，退开了。「{realm_title}」这份进了你的篓。",
            "success": f"你留了大半{thing}，只撕一点给{third}做样子。你说：「救急可以，整份不行。」{npc}盯着你的袖子，没能把剩下的要回去。「{realm_title}」你占了大头。",
            "failure": f"你把{thing}往自己篓里塞的时候被{npc}看见，两人拉扯，{thing}掉进泥里，谁也不肯先捡。「{realm_title}」便宜没占到。",
            "huge-failure": f"你伸手太急，{npc}连{thing}带你的篓一起掀翻，当众说你要私吞。{third}什么都没分到。「{realm_title}」你被看着空手离开。",
        },
        "厚德": {
            "huge-success": f"你把{thing}按回原处，对{npc}和{third}说：「这份不动。我连夜再去取一份来，两头都有。」你真的取回来了。「{realm_title}」没有人空手。",
            "success": f"你留下一半{thing}，答应缺的由你补。{npc}虽然不信，还是等你把补上的那份放进他手里。「{realm_title}」你多走了一趟。",
            "failure": f"你说自己再去取，{npc}不肯等，当场把{thing}拆开。你补回来的那份他不收。「{realm_title}」你的好意没落地。",
            "huge-failure": f"你转身去补{thing}的空当，{npc}把原份带走，{third}也散了。你取回来的时候坡上已经没有人。「{realm_title}」你白跑一趟。",
        },
    }
    return bank[word]


def responses_for(title: str, npc: str, thing: str, third: str, gain: int) -> list[dict]:
    rows = []
    for element, side, word in WORDS:
        texts = tier_results(title, npc, thing, third, word)
        results = {}
        for tier in TIERS:
            results[tier] = {
                "text": texts[tier],
                "cultivationFactor": FACTORS[tier],
                "cultivationGain": gain * FACTORS[tier],
            }
        stance = {
            "守正": f"伤者先用这份{thing}。你的份，我再补。",
            "冷酷": f"让开。{thing}我拿走，谁再出声就谁吃亏。",
            "热血": f"先护住{third}。{npc}，你的份我担。",
            "贪婪": f"{thing}归我。你要，拿别的来换。",
            "厚德": f"这份先不动。我再去取一份，两头都有。",
        }[word]
        rows.append(
            {
                "element": element,
                "side": side,
                "word": word,
                "text": stance,
                "results": results,
            }
        )
    return rows


def performance(title: str, npc: str, thing: str, third: str, pronoun: str, spot: str, claim: str) -> list[dict]:
    return [
        beat(
            f"你在{spot}停住，把空篓放上石头，自己先走到{thing}旁边。",
            [
                ("你", f"{npc}，手松开。{thing}还在原处。"),
                (npc, "我先看见的。你来晚了。"),
            ],
        ),
        beat(
            f"你在{third}侧边蹲下，看清{pronoun}为什么离不了{thing}，袖子却没有先伸出去。",
            [
                ("你", f"{third}还靠着它。这{thing}现在不能直接拿走。"),
                (npc, claim),
            ],
        ),
        beat(
            f"你用小臂挡住{npc}伸向{thing}的手，没有让那一下碰到{thing}。",
            [
                ("你", f"再抢就毁。毁了，你和{third}都用不成。"),
                (npc, "那你说，这份归谁。"),
            ],
        ),
        beat(
            f"你的手停在{thing}上方。{npc}的指节发白，{third}的动静一下一下碰着你的腕。",
            [
                (npc, "你今天到底帮谁？"),
                ("你", f"{npc}，你先松手。这份怎么分，我说完再动。"),
            ],
        ),
    ]


def background(
    land: str,
    spot: str,
    npc: str,
    thing: str,
    third: str,
    third_need: str,
    claim: str,
    errand: str,
    title: str,
    opener: str,
) -> str:
    text = (
        f"{opener}"
        f"你来{land}的{spot}，是为了{errand}，要取的是{thing}。"
        f"{npc}比你先到，手按在{thing}上，开口就是：{claim}。"
        f"旁边{third}也靠着这份{thing}，少了它，{third_need}。"
        f"{thing}只有这一份。{npc}要拿走，{third}离不开。"
        f"你把篓放下，先看清「{title}」要怎么了。"
    )
    if len(text) < 100:
        text += f"雾还没散，谁先松手，{thing}就归谁。"
    if len(text) > 200:
        raise SystemExit(f"背景超长 {len(text)}：{title}")
    return text


OPENERS = (
    "晨雾还贴在石面上。",
    "灯只剩一豆，风一吹就斜。",
    "雨刚停，石头还在滴水。",
    "天没亮透，地上已经有人蹲过。",
    "更鼓刚过，这一处安静得能听见水响。",
    "药香淡了，热气却还在往上冒。",
)


def slot_stage(index: int) -> tuple[str, str, int]:
    """100 条里：前期 34、中期 33、后期 33。奇遇在每阶开头。"""
    if index < 34:
        stage, local, stories = "前期", index, 14
    elif index < 67:
        stage, local, stories = "中期", index - 34, 13
    else:
        stage, local, stories = "后期", index - 67, 13
    kind = "story" if local < stories else "daily"
    return stage, kind, local


def titles_for(realm: str) -> list[str]:
    things = THINGS[realm]
    names = []
    for index in range(100):
        spot = PLACES[index % len(PLACES)]
        thing = things[(index // len(PLACES)) % len(things)]
        names.append(f"{spot}的{thing}")
    if len(names) != len(set(names)):
        raise SystemExit(f"{realm} 标题撞车")
    return names


def spec_at(realm: str, index: int) -> dict:
    titles = titles_for(realm)
    thing = THINGS[realm][(index // len(PLACES)) % len(THINGS[realm])]
    third, pronoun, third_need = THIRDS[index % len(THIRDS)]
    return {
        "title": titles[index],
        "land": LANDS[index % len(LANDS)],
        "spot": PLACES[index % len(PLACES)],
        "thing": thing,
        "npc": NAMES[index % len(NAMES)],
        "third": third,
        "pronoun": pronoun,
        "third_need": third_need,
        "claim": CLAIMS[index % len(CLAIMS)],
        "errand": ERRANDS[index % len(ERRANDS)],
        "opener": OPENERS[index % len(OPENERS)],
    }


def apply_anchor(realm: str, index: int, stage: str, kind: str, spec: dict) -> dict:
    """少数旧编号还要能被结算和掉落测试找到，正文按新标准重写。"""
    spec = dict(spec)
    if realm == "炼气" and index == 0:
        spec.update(
            {
                "id": "lianqi-03",
                "title": "溪畔灵鲤",
                "land": "灵泉",
                "spot": "溪石边",
                "thing": "那尾灵鲤",
                "npc": "周晚",
                "third": "一条翻白肚的灵鲤",
                "pronoun": "它",
                "third_need": "它离了水就活不成",
                "claim": "鲤是我先网到的",
                "errand": "把师门要的灵鲤送去溪潭",
                "itemGrants": ["pojing-dan", "pojing-dan"],
            }
        )
    elif realm == "炼气" and stage == "前期" and kind == "daily" and index == 14:
        spec["id"] = "daily-lianqi-01"
        spec["itemGrants"] = ["huiqi-dan"]
    elif realm == "炼气" and stage == "前期" and kind == "daily" and index == 15:
        spec.update(
            {
                "id": "lianqi-01",
                "title": "山道拾遗",
                "land": "金脉",
                "spot": "山道石阶",
                "thing": "那枚玉简",
                "npc": "周晚",
                "third": "一只后腿受伤的灵狐",
                "pronoun": "它",
                "third_need": "它正用玉简上的凉气压伤口",
                "claim": "玉简是我先捡到的",
                "errand": "把山道上的遗物交回藏经阁",
                "gain": 8,
                "staminaCost": 10,
            }
        )
    elif realm == "筑基" and index == 0:
        spec["id"] = "zhuji-01"
        spec["grants"] = ["@realm"]
    elif realm == "筑基" and stage == "中期" and kind == "story" and index == 34:
        spec["id"] = "zhuji-02"
        spec["grants"] = ["@realm"]
    elif realm == "金丹" and index == 0:
        spec["id"] = "jindan-01"
        spec["grants"] = ["@realm"]
    elif realm == "金丹" and stage == "中期" and kind == "story" and index == 34:
        spec["id"] = "jindan-04"
        spec["itemGrants"] = ["pojing-dan"]
        spec["grants"] = ["@realm"]
    return spec


def choice_lines(title: str, npc: str, third: str) -> dict[str, str]:
    return {
        "守正": f"守正：伤者先用「{title}」。{npc}的份，你再补。",
        "冷酷": f"冷酷：让开。「{title}」你拿走，谁再出声就谁吃亏。",
        "热血": f"热血：先护住{third}。「{title}」给{third}，{npc}，你的份我担。",
        "贪婪": f"贪婪：「{title}」归你。{npc}要，拿别的来换。",
        "厚德": f"厚德：「{title}」先不动。你再去取一份，两头都有。",
    }


def build_options(
    rows: list[dict],
    title: str,
    npc: str,
    third: str,
    gain: int,
    stamina: int,
    grants: list[str] | None = None,
    item_grants: list[str] | None = None,
) -> list[dict]:
    lines = choice_lines(title, npc, third)
    options = []
    for row in rows:
        option: dict = {
            "text": lines[row["word"]],
            "outcome": row["results"]["success"]["text"],
            "cultivationGain": gain,
            "staminaCost": stamina,
        }
        if grants:
            option["grants"] = list(grants)
        if item_grants:
            option["itemGrants"] = list(item_grants)
        options.append(option)
    return options


def build_one(realm: str, index: int, used_titles: set[str]) -> dict:
    stage, kind, local = slot_stage(index)
    spec = apply_anchor(realm, index, stage, kind, spec_at(realm, index))
    title = spec["title"]
    if title in used_titles:
        raise SystemExit(f"标题重复：{title}")
    used_titles.add(title)
    gain = spec.get("gain", base_gain(realm, stage))
    npc = spec["npc"]
    thing = spec["thing"]
    third = spec["third"]
    text = background(
        spec["land"],
        spec["spot"],
        npc,
        thing,
        third,
        spec["third_need"],
        spec["claim"],
        spec["errand"],
        title,
        spec["opener"],
    )
    rows = responses_for(title, npc, thing, third, gain)
    prefix = REALM_KEY[realm]
    if "id" in spec:
        event_id = spec["id"]
    elif kind == "story":
        event_id = f"{prefix}-s{STAGE_KEY[stage]}{local + 1:02d}"
    else:
        event_id = f"daily-{prefix}-{STAGE_KEY[stage]}-{local + 1:02d}"
    grants = spec.get("grants", ["@realm"]) if realm == "炼气" or spec.get("grants") else None
    event = {
        "id": event_id,
        "kind": kind,
        "realm": realm,
        "stage": stage,
        "title": title,
        "text": text,
        "background": text,
        "location": spec["land"],
        "weeks": (index % 3) + 1,
        "baseGain": gain,
        "performance": performance(title, npc, thing, third, spec["pronoun"], spec["spot"], spec["claim"]),
        "responses": rows,
        "options": build_options(
            rows,
            title,
            npc,
            third,
            gain,
            spec.get("staminaCost", 10),
            grants,
            spec.get("itemGrants"),
        ),
    }
    return event


def mark_yin(events: list[dict]) -> None:
    """九个阶位各留一条阴面日常，取该阶最后一条，避开已经定死编号的日常。"""
    last: dict[tuple[str, str], dict] = {}
    for event in events:
        if event["kind"] != "daily":
            continue
        if event["id"] in {"lianqi-01", "daily-lianqi-01"}:
            continue
        last[(event["realm"], event["stage"])] = event
    if len(last) != 9:
        raise SystemExit(f"阴面阶位没有铺满：{sorted(last)}")
    gate_i = 0
    for key in ((realm, stage) for realm in REALMS for stage in STAGES):
        event = last[key]
        if key == ("炼气", "前期"):
            event["id"] = "yin-tier-lianqi-1-01"
            gate = YIN_GATES[0]
        else:
            gate = YIN_GATES[gate_i % len(YIN_GATES)]
            gate_i += 1
            prefix = REALM_KEY[event["realm"]]
            event["id"] = f"yin-tier-{prefix}-{STAGE_KEY[event['stage']]}-01"
        event["gate"] = {"element": gate["element"], "side": "yin", "min": 1}


def build_lianxi() -> list[dict]:
    events: list[dict] = []
    used: set[str] = set()
    ids: set[str] = set()
    for realm in REALMS:
        bucket = [build_one(realm, index, used) for index in range(100)]
        for event in bucket:
            if event["id"] in ids:
                raise SystemExit(f"id 重复：{event['id']}")
            ids.add(event["id"])
        events.extend(bucket)
    mark_yin(events)
    # 阴面改 id 之后再查一次。
    seen: set[str] = set()
    for event in events:
        if event["id"] in seen:
            raise SystemExit(f"阴面改号后 id 重复：{event['id']}")
        seen.add(event["id"])
    stories = [event for event in events if event["kind"] == "story"]
    dailies = [event for event in events if event["kind"] == "daily"]
    return stories + dailies


def build_together() -> list[dict]:
    events = []
    index = 0
    for realm in REALMS:
        for n in range(10):
            stage = STAGES[n % 3]
            land = LANDS[n % len(LANDS)]
            title = f"结伴{PLACES[n]}·{realm}"
            npc = NAMES[n + 10]
            thing = "这一程的路"
            third = "同境界同阶位的同行人"
            gain = max(1, round(base_gain(realm, stage) * 0.6))
            text = background(
                land,
                PLACES[n],
                npc,
                thing,
                third,
                "分头走就会在雾里失散",
                "他要走近路",
                "和同阶的人一起把这段路走完",
                title,
                OPENERS[n % len(OPENERS)],
            )
            rows = responses_for(title, npc, thing, third, gain)
            events.append(
                {
                    "id": f"together-{index + 1:02d}",
                    "kind": "daily",
                    "realm": realm,
                    "stage": stage,
                    "together": True,
                    "title": title,
                    "text": text,
                    "background": text,
                    "location": land,
                    "weeks": (n % 3) + 1,
                    "baseGain": gain,
                    "performance": performance(title, npc, thing, third, "他", PLACES[n], "他要走近路"),
                    "responses": rows,
                    "options": build_options(
                        rows,
                        title,
                        npc,
                        third,
                        gain,
                        10,
                        ["@realm"] if realm == "炼气" else None,
                    ),
                }
            )
            index += 1
    return events


def check_event(event: dict, texts: set[str]) -> None:
    background_text = event["background"]
    if background_text != event["text"]:
        raise SystemExit(f"{event['id']} 背景和正文不一致")
    if len(background_text) < 100 or len(background_text) > 200:
        raise SystemExit(f"{event['id']} 背景 {len(background_text)} 字")
    if "你" not in background_text:
        raise SystemExit(f"{event['id']} 背景没有主角")
    if "的" in event["title"] and event["id"] not in {"lianqi-01", "lianqi-03"}:
        spot, thing = event["title"].split("的", 1)
        if spot not in background_text or thing not in background_text:
            raise SystemExit(f"{event['id']} 标题和现场不一致：{event['title']}")
    if background_text in texts:
        raise SystemExit(f"{event['id']} 背景重复")
    texts.add(background_text)
    beats = event["performance"]
    if not isinstance(beats, list) or not 3 <= len(beats) <= 5:
        raise SystemExit(f"{event['id']} 出演段数不对")
    player_lines = 0
    for part in beats:
        if "你" not in part["action"] or len(part["action"]) < 12:
            raise SystemExit(f"{event['id']} 行动不够")
        said = False
        for line in part["lines"]:
            if len(line["text"]) < 4:
                raise SystemExit(f"{event['id']} 对白太短")
            if line["speaker"] == "你":
                said = True
                player_lines += 1
        if not said:
            raise SystemExit(f"{event['id']} 有一段主角没说话")
    if player_lines < 3:
        raise SystemExit(f"{event['id']} 主角说话少于三句")
    words = [row["word"] for row in event["responses"]]
    if words != ["守正", "冷酷", "热血", "贪婪", "厚德"]:
        raise SystemExit(f"{event['id']} 性格结果不全：{words}")
    for row in event["responses"]:
        got = [tier for tier in row["results"]]
        if got != list(TIERS):
            raise SystemExit(f"{event['id']} 档序不对")
        for tier in TIERS:
            result = row["results"][tier]
            if len(result["text"]) < 40 or "你" not in result["text"]:
                raise SystemExit(f"{event['id']} {row['word']} {tier} 结果太短")
            if result["text"] in texts:
                raise SystemExit(f"{event['id']} 结果重复")
            texts.add(result["text"])
            if result["cultivationFactor"] != FACTORS[tier]:
                raise SystemExit(f"{event['id']} 倍数不对")
            if result["cultivationGain"] != event["baseGain"] * FACTORS[tier]:
                raise SystemExit(f"{event['id']} 修为不对")
    if len(event["options"]) < 2 or len(event["options"]) != len(event["responses"]):
        raise SystemExit(f"{event['id']} 选项应与五种性格应对一一对应")
    seen_labels: set[str] = set()
    for option, row in zip(event["options"], event["responses"]):
        if row["word"] not in option["text"] or event["title"] not in option["text"]:
            raise SystemExit(f"{event['id']} 选项没有对上性格：{option['text']}")
        if option["text"] in seen_labels:
            raise SystemExit(f"{event['id']} 选项文案重复")
        seen_labels.add(option["text"])
        if option["cultivationGain"] != event["baseGain"]:
            raise SystemExit(f"{event['id']} 选项修为不是基数")
    if event["weeks"] not in (1, 2, 3):
        raise SystemExit(f"{event['id']} 周数不对")
    if event["location"] not in LANDS:
        raise SystemExit(f"{event['id']} 灵地不对")


def check_pool(events: list[dict], together: list[dict]) -> None:
    texts: set[str] = set()
    for event in events + together:
        check_event(event, texts)
    by_realm: dict[str, list[dict]] = {realm: [] for realm in REALMS}
    for event in events:
        by_realm[event["realm"]].append(event)
    for realm, bucket in by_realm.items():
        if len(bucket) != 100:
            raise SystemExit(f"{realm} {len(bucket)} 条")
        stories = [event for event in bucket if event["kind"] == "story"]
        dailies = [event for event in bucket if event["kind"] == "daily"]
        if len(stories) != 40 or len(dailies) != 60:
            raise SystemExit(f"{realm} 奇遇 {len(stories)} 日常 {len(dailies)}")
        for stage in STAGES:
            stage_events = [event for event in bucket if event["stage"] == stage]
            lands = {event["location"] for event in stage_events}
            if lands != set(LANDS):
                raise SystemExit(f"{realm}{stage} 灵地没铺满：{lands}")
            if sum(event["kind"] == "story" for event in stage_events) < 2:
                raise SystemExit(f"{realm}{stage} 奇遇不足")
    yin = [event for event in events if str(event["id"]).startswith("yin-tier-")]
    if len(yin) != 9:
        raise SystemExit(f"阴面 {len(yin)} 条")
    if any(event.get("gate", {}).get("side") != "yin" for event in yin):
        raise SystemExit("阴面门槛不对")
    if any(event.get("gate") for event in events if not str(event["id"]).startswith("yin-tier-")):
        raise SystemExit("不该有门槛的事件写了门槛")
    grants = [
        event
        for event in events
        if any("@realm" in (option.get("grants") or []) for option in event["options"])
    ]
    for realm, expect in (("炼气", 100), ("筑基", 2), ("金丹", 2)):
        got = sum(event["realm"] == realm for event in grants)
        if got != expect:
            raise SystemExit(f"{realm} 功法掉落 {got}，应为 {expect}")
    if not any(event["id"] == "lianqi-01" and event["location"] == "金脉" for event in events):
        raise SystemExit("山道拾遗没有落在金脉")
    if not any(
        event["title"] == "溪畔灵鲤" and event["options"][0].get("itemGrants") == ["pojing-dan", "pojing-dan"]
        for event in events
    ):
        raise SystemExit("溪畔灵鲤没有两枚破境丹")
    for realm in REALMS:
        if sum(event["realm"] == realm for event in together) != 10:
            raise SystemExit(f"{realm} 多人历练不是 10 条")


def main() -> None:
    events = build_lianxi()
    together = build_together()
    check_pool(events, together)
    OUT.mkdir(parents=True, exist_ok=True)
    for path, payload in ((LIANXI, events), (TOGETHER, together)):
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"写入 {path}，{len(payload)} 条")
    stories = sum(event["kind"] == "story" for event in events)
    print(f"奇遇 {stories}，日常 {len(events) - stories}，每境 100")


if __name__ == "__main__":
    main()
