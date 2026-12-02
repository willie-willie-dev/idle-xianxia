"""事件生成器。

一条事件先是一份入参，再写成场面。入参是两轴交在一起：

- 纵轴：核心矛盾、起因、触发。选择和走向由这场矛盾展开。
- 横轴：物、人、地点。物有名字和特点，人有自己的说法，地点从头到尾不换。

只有标着同一份物的起因、触发、相关者和人物才能拼在一起。
拼完之后才写背景、出演、选项和四档走向。

三个境界各四十条：二十条只有你和这份东西，二十条场上还有一个对你开口的人。
文字站在正在伸手的人身上：先写冷热、雾、血和指节，再写这一下要做什么。
主角写成「你」，玩家就是这双手。
有人对你开口时，正文里只写〈npc〉。名字放在这条事件的 npc 字段，显示时再填。
没有这个人，正文里就不出现第二个人，也不对人开口。
场上只有你时，那几句是自言自语，不写成对谁说的话。
有人对你开口时，才用说话的口气，话是说给那个人的。

灵气不是事后贴上去的。每份物自带一条来路：这一场里，灵气从哪一样东西、经哪一下、到你身上。
来路写在伸手之前，要同时点到物、相关者和灵气，并写明它怎么过去。写得太短、缺了因果，生成直接失败。
做成的那一档，正文写这一口回到你身上；没做成的那一档，正文写只剩一点，不能沿用做成的那句。

人名批量替换和功法名替换另留接口，这一版不改写正文。
功法和丹药仍按游戏循环另挂，来路约束先卡住灵气。
"""

from __future__ import annotations

import json
from dataclasses import dataclass, replace
from itertools import product

NPC = "〈npc〉"
VOICE = (
    "站在你正在伸手的那一下：雾、血、凉和指节先到，结论后到。"
    "主角称「你」。有人对你开口时，正文只记〈npc〉，名字放在事件的 npc 字段。"
    "没有这个人，正文里不出现第二个人，也不对人开口。"
    "场上只有你时，那几句是自言自语。有人对你开口时，话才是说给那个人的。"
    "灵气只从伸手之前已经写明的那条来路来。来路不够，生成失败。"
)


WORDS = (
    ("metal", "yang", "守正"),
    ("metal", "yin", "冷酷"),
    ("fire", "yang", "热血"),
    ("fire", "yin", "贪婪"),
    ("earth", "yang", "厚德"),
)
TIERS = ("huge-success", "success", "failure", "huge-failure")
FACTORS = {"huge-success": 2, "success": 1, "failure": 0.5, "huge-failure": 0.25}
SERVES = {"守正", "热血", "厚德"}


@dataclass(frozen=True)
class Place:
    land: str
    spot: str
    air: str
    thing_key: str


@dataclass(frozen=True)
class Thing:
    key: str
    name: str
    phrase: str
    trait: str
    only: str
    ruined: str


@dataclass(frozen=True)
class Person:
    key: str
    name: str
    claim: str
    press: str
    thing_key: str


@dataclass(frozen=True)
class Stake:
    name: str
    pronoun: str
    need: str
    rely: str
    both: str
    near: str
    use: str
    aside: str
    guard: str
    thing_key: str


@dataclass(frozen=True)
class Origin:
    key: str
    label: str
    why: str
    thing_key: str


@dataclass(frozen=True)
class Trigger:
    key: str
    label: str
    arrival: str
    grip: str
    tail: str
    where: str
    block: str
    recover: str
    thing_key: str


@dataclass(frozen=True)
class Link:
    """这场经历怎样变成灵气。bridge 写在伸手之前，earned / missed 只出现在对应的结算里。"""

    bridge: str
    earned: str
    missed: str


@dataclass(frozen=True)
class EventInput:
    """生成一条事件的全部入参。选择和走向不在这里另起一件事。"""

    conflict: str
    thing: Thing
    place: Place
    stake: Stake
    origin: Origin
    trigger: Trigger
    link: Link
    person: Person | None = None
    realm: str = "炼气"
    stage: str = "前期"
    company: str = "solo"
    kind: str = "story"
    weeks: int = 1
    base_gain: int = 10

    def title(self) -> str:
        return f"{self.place.spot}的{self.thing.name}·{self.origin.label}·{self.trigger.label}"

    def input_id(self) -> str:
        realm_key = {"炼气": "lianqi", "筑基": "zhuji", "金丹": "jindan"}[self.realm]
        return "-".join(
            (realm_key, self.company, self.thing.key, self.origin.key, self.trigger.key)
        )


@dataclass(frozen=True)
class Substitution:
    """事后替换。相同性情的人换名，相同功法换功法名。现在不实现。"""

    names: dict[str, str] | None = None
    techniques: dict[str, str] | None = None


def apply_substitution(event: dict, substitution: Substitution | None = None) -> dict:
    """保留接口。传入替换表时明确拒绝，避免假装已经换过。"""
    if substitution is None:
        return event
    if substitution.names or substitution.techniques:
        raise NotImplementedError("人名和功法的替换接口已留，尚未实现")
    return event


from matrix_catalog import KITS, LINKS

REALM_KEY = {"炼气": "lianqi", "筑基": "zhuji", "金丹": "jindan"}
STAGES = ("前期", "中期", "后期")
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
PILL_ID = "matrix-lianqi-solo-herb-pick-slip"
HUIQI_ID = "matrix-lianqi-solo-herb-pick-late"


def _thing(row, key):
    return Thing(key, row[1], row[2], row[3], row[4], row[5])


def _place(row, key):
    return Place(row[0], row[1], row[2], key)


def _stake(row, key):
    return Stake(row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7], row[8], key)


def _origin(row, key):
    return Origin(row[0], row[1], row[2], key)


def _trigger(row, key):
    return Trigger(row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7], key)


def _person(row, key):
    return Person(row[0], row[1], row[2], row[3], key)


def _kits():
    built = []
    for raw in KITS:
        key = raw["thing"][0]
        built.append(
            {
                "realm": raw["realm"],
                "thing": _thing(raw["thing"], key),
                "place": _place(raw["place"], key),
                "stake": _stake(raw["stake"], key),
                "origins": tuple(_origin(row, key) for row in raw["origins"]),
                "pair": tuple(_trigger(row, key) for row in raw["pair"]),
                "solo": tuple(_trigger(row, key) for row in raw["solo"]),
                "person": _person(raw["person"], key),
                "link": Link(*LINKS[key]),
            }
        )
    return tuple(built)


KIT_ROWS = _kits()
PEOPLE = tuple(row["person"] for row in KIT_ROWS)


def _tail(seed: EventInput, word: str, tier: str) -> str:
    """只有把东西交给这一头、并且做成了，才写灵气回到你身上。拿走、没做成，都只剩一点。"""
    if word in SERVES and FACTORS[tier] >= 1:
        return seed.link.earned
    return seed.link.missed


def _gain(seed: EventInput, word: str) -> float:
    if word in SERVES:
        return seed.base_gain
    return max(1, round(seed.base_gain * 0.25))


def base_gain_for(realm: str, stage: str) -> int:
    return max(1, round(THRESHOLDS[(realm, stage)] / 10))


def assemble() -> list[EventInput]:
    """三个境界各二十条单人、二十条多人。同一份物的入参才拼在一起。"""
    seeds: list[EventInput] = []
    for row in KIT_ROWS:
        for company, triggers in (("together", row["pair"]), ("solo", row["solo"])):
            for origin, trigger in product(row["origins"], triggers):
                seeds.append(
                    EventInput(
                        conflict="夺宝",
                        thing=row["thing"],
                        place=row["place"],
                        stake=row["stake"],
                        origin=origin,
                        trigger=trigger,
                        link=row["link"],
                        person=row["person"] if company == "together" else None,
                        realm=row["realm"],
                        company=company,
                    )
                )
    staged: list[EventInput] = []
    buckets: dict[tuple[str, str], list[EventInput]] = {}
    for seed in seeds:
        buckets.setdefault((seed.realm, seed.company), []).append(seed)
    for rows in buckets.values():
        for index, seed in enumerate(rows):
            stage = STAGES[index % 3]
            staged.append(
                replace(
                    seed,
                    stage=stage,
                    weeks=(index % 3) + 1,
                    base_gain=base_gain_for(seed.realm, stage),
                )
            )
    return staged


def _beat(action: str, lines: list[tuple[str, str]]) -> dict:
    return {
        "action": action,
        "lines": [{"speaker": speaker, "text": text} for speaker, text in lines],
    }


def _grip_clause(seed: EventInput) -> str:
    person = NPC
    thing = seed.thing.phrase
    grip = seed.trigger.grip
    tail = seed.trigger.tail
    if tail.startswith("，"):
        return f"{person}{grip}{thing}{tail}"
    if tail:
        return f"{person}{grip}{thing}{tail}"
    return f"{person}{grip}{thing}"


def _air(place: Place) -> str:
    return place.air if place.air.endswith("。") else f"{place.air}。"


def background_of(seed: EventInput) -> str:
    if seed.person is None:
        raise ValueError(f"{seed.input_id()} 是多人事件，却没有人物")
    stake = seed.stake
    thing = seed.thing
    place = seed.place
    return (
        f"{_air(place)}"
        f"你在{place.land}的{place.spot}把脚步放慢，是为了{seed.origin.why}。"
        f"{seed.trigger.arrival}。你看清{_grip_clause(seed)}，开口就是：{seed.person.claim}。"
        f"你再低下眼。{stake.name}，{stake.need}。"
        f"{seed.link.bridge}"
        f"{thing.only}。"
        f"你听见自己的呼吸。{NPC}要把{thing.phrase}拿走。{stake.rely}。"
        f"{thing.trait}。你的手抬到一半，还没有落下。"
    )


def background_solo(seed: EventInput) -> str:
    stake = seed.stake
    thing = seed.thing
    place = seed.place
    return (
        f"{_air(place)}"
        f"你在{place.land}的{place.spot}把脚步放慢，是为了{seed.origin.why}。"
        f"{seed.trigger.arrival}。你看清{thing.phrase}{seed.trigger.where}。"
        f"你再低下眼。{stake.name}，{stake.need}。"
        f"{seed.link.bridge}"
        f"{thing.only}。"
        f"你听见自己的呼吸。这份要是离开，{stake.rely}。"
        f"{thing.trait}。你的手抬到一半，还没有落下。"
    )


def _fill(seed: EventInput, template: str) -> str:
    return template.format(phrase=seed.thing.phrase, ruined=seed.thing.ruined)


def performance_of(seed: EventInput) -> list[dict]:
    person = NPC
    thing = seed.thing
    stake = seed.stake
    spot = seed.place.spot
    where = f"{thing.phrase}{seed.trigger.where}"
    return [
        _beat(
            f"你在{spot}停住。{seed.place.air}你看见{where}。",
            [
                ("你", f"{person}，先停手。{where}。"),
                (person, seed.person.claim + "。"),
            ],
        ),
        _beat(
            f"你侧过身靠近{stake.name}，看清{stake.need}。这一下你没有先伸手。",
            [
                ("你", f"{stake.rely}。{thing.phrase}现在不能就这样拿走。"),
                (person, seed.person.press),
            ],
        ),
        _beat(
            _fill(seed, seed.trigger.block),
            [
                ("你", f"再抢就毁。{thing.phrase}再抢就没了。毁了，{stake.both}。"),
                (person, "那你说，这份归谁。"),
            ],
        ),
        _beat(
            f"你的手停在{thing.phrase}上方，还没有落下。{person}盯着你的腕，{stake.near}。",
            [
                (person, "你今天到底帮谁？"),
                ("你", f"{person}，你先松手。这份怎么分，我说完再动。"),
            ],
        ),
    ]


def _outcomes(seed: EventInput, word: str) -> dict[str, str]:
    person = NPC
    thing = seed.thing
    stake = seed.stake
    name = stake.name
    phrase = thing.phrase
    spot = seed.place.spot
    bank = {
        "守正": {
            "huge-success": (
                f"你{seed.trigger.recover.format(phrase=phrase)}，{stake.use}。{thing.trait}。"
                f"你对{person}说：「你的份，我随后补。」{person}看了你一会儿，把手松开了。"
            ),
            "success": (
                f"你按住{phrase}，分出能应急的那一点给{name}，其余还留在原处。"
                f"你说：「先救急，余下归你。缺的我再补。」{person}哼了一声，没有把整份夺走。"
            ),
            "failure": (
                f"你说先给{name}的时候手慢了一步。{person}把{phrase}整份拽起，{name}只沾到一点。"
                f"你这一趟，没人认这份约定。"
            ),
            "huge-failure": (
                f"你话音未落，{person}已经把{phrase}拿走，肩头把你顶开。{name}还留在原地。"
                f"你喊{person}回来，{person}头也不回。"
            ),
        },
        "冷酷": {
            "huge-success": (
                f"你看着{person}，说：「让开。{phrase}我拿走。谁再出声，谁就吃亏。」"
                f"{person}的手松开。你收起{phrase}，{stake.aside}。"
            ),
            "success": (
                f"你一声不吭，把{phrase}从{person}手里抽出来，收到自己这边。"
                f"{person}骂了一句，到底没扑上来。{name}没有分到。"
            ),
            "failure": (
                f"你冷着脸去夺{phrase}，{person}早防着。{thing.ruined}。你这一吓，没吓住。"
            ),
            "huge-failure": (
                f"你刚说让开，{person}先动手，{phrase}被夺走。你跪在{spot}上，{name}也没护住。"
            ),
        },
        "热血": {
            "huge-success": (
                f"{stake.guard}，{stake.use}。{thing.trait}。"
                f"你说：「先护这一头。{person}，你的份我担。」这一下挡住了。"
            ),
            "success": (
                f"你抢在{person}前面按住{phrase}，分给{name}最急的那一点，自己的手被刮破了。"
                f"你说：「划到我，不算完。」"
            ),
            "failure": (
                f"你冲得太快，{phrase}在你和{person}手里出事。{thing.ruined}。{name}只接到剩下的一点。"
            ),
            "huge-failure": (
                f"你挡上去的时候脚下一滑，{person}连{phrase}一起从你臂弯过去。{name}没护住。"
            ),
        },
        "贪婪": {
            "huge-success": (
                f"你先把{phrase}拢到自己这边，才对{person}说：「归我。你要，拿别的来换。」"
                f"{person}权衡了一下，退开了。{name}什么都没得到。"
            ),
            "success": (
                f"你留下大半{phrase}，只分一点给{name}做样子。"
                f"你说：「救急可以，整份不行。」{person}没能把剩下的要回去。"
            ),
            "failure": (
                f"你把{phrase}往自己这边收的时候被{person}看见，两人拉扯。{thing.ruined}。谁也不肯先松手。"
            ),
            "huge-failure": (
                f"你伸手太急，{person}把{phrase}连你的器具一起掀翻，当众说你要私吞。{name}没有分到。"
            ),
        },
        "厚德": {
            "huge-success": (
                f"你把{phrase}按回原处，对{person}和{name}说：「这份不动。我再去取一份，两头都有。」"
                f"你真的取回来了。{spot}上没有人空手。"
            ),
            "success": (
                f"你留下一半{phrase}，答应缺的由你补。"
                f"{person}虽然不信，还是等你把补上的那份交到手里。"
            ),
            "failure": (
                f"你说自己再去取，{person}不肯等，当场动了{phrase}。{thing.ruined}。"
                f"你补回来的那份，{person}不收。"
            ),
            "huge-failure": (
                f"你转身去补的空当，{person}把{phrase}带走，{name}这边也空了。"
                f"你取回来的时候，{spot}上已经没有人。"
            ),
        },
    }
    where = f"{seed.thing.phrase}{seed.trigger.where}。"
    return {
        tier: where + text + _tail(seed, word, tier)
        for tier, text in bank[word].items()
    }


def performance_solo(seed: EventInput) -> list[dict]:
    thing = seed.thing
    stake = seed.stake
    spot = seed.place.spot
    where = f"{thing.phrase}{seed.trigger.where}"
    return [
        _beat(
            f"你在{spot}停住。{seed.place.air}你看见{where}。",
            [("你", f"手先停着。……{where}。")],
        ),
        _beat(
            f"你侧过身靠近{stake.name}，看清{stake.need}。这一下你没有先伸手。",
            [("你", f"{stake.rely}。{thing.phrase}要是现在拿走，就来不及了。")],
        ),
        _beat(
            _fill(seed, seed.trigger.block),
            [("你", f"再错一步就完了。{thing.phrase}再错就没了。{stake.both}。")],
        ),
        _beat(
            f"你的手停在{thing.phrase}上方，还没有落下。{stake.near}。",
            [("你", "先顾这一头，还是先把自己的那一趟做完。")],
        ),
    ]


def _outcomes_solo(seed: EventInput, word: str) -> dict[str, str]:
    thing = seed.thing
    stake = seed.stake
    name = stake.name
    phrase = thing.phrase
    spot = seed.place.spot
    bank = {
        "守正": {
            "huge-success": (
                f"你{seed.trigger.recover.format(phrase=phrase)}，{stake.use}。{thing.trait}。"
                f"你把自己的那一趟记在后面。"
            ),
            "success": (
                f"你按住{phrase}，分出能应急的那一点给{name}，其余还留在原处。"
                f"你在心里把这句话按住：先救急，缺的再补。"
            ),
            "failure": (
                f"你打算先给{name}，手慢了一步，{phrase}偏了一下，{name}只沾到一点。"
            ),
            "huge-failure": (
                f"你脚下一滑，{phrase}离开了原处。{name}还留在{spot}，你没有护住。"
            ),
        },
        "冷酷": {
            "huge-success": (
                f"你看着{phrase}，在心里把这句话定下来：这份归自己。你收起它，{stake.aside}。"
            ),
            "success": (
                f"你一声不吭把{phrase}收到自己这边。{name}没有分到。"
            ),
            "failure": (
                f"你冷着脸去拿{phrase}，手劲用过了。{thing.ruined}。你这一下，没拿稳。"
            ),
            "huge-failure": (
                f"你刚伸手，{phrase}就从你指间滑走。你跪在{spot}上，{name}也没护住。"
            ),
        },
        "热血": {
            "huge-success": (
                f"{stake.guard}，{stake.use}。{thing.trait}。你只在齿间咬着这一句：先护这一头。这一下挡住了。"
            ),
            "success": (
                f"你按住{phrase}，分给{name}最急的那一点，自己的手被刮破了。"
                f"你吸了口气，把这句话留在齿间：划到了，也不算完。"
            ),
            "failure": (
                f"你冲得太快，{phrase}在你手里出事。{thing.ruined}。{name}只接到剩下的一点。"
            ),
            "huge-failure": (
                f"你挡上去的时候脚下一滑，{phrase}从你臂弯过去。{name}没护住。"
            ),
        },
        "贪婪": {
            "huge-success": (
                f"你先把{phrase}拢到自己这边，才在心里定了这一句：归自己。{name}什么都没得到。"
            ),
            "success": (
                f"你留下大半{phrase}，只分一点给{name}做样子。你在心里把话说死：救急可以，整份不行。"
            ),
            "failure": (
                f"你把{phrase}往自己这边收的时候手忙了。{thing.ruined}。这一下没能把整份拿走。"
            ),
            "huge-failure": (
                f"你伸手太急，{phrase}翻倒在{spot}上。{name}没有分到。"
            ),
        },
        "厚德": {
            "huge-success": (
                f"你把{phrase}按回原处，在心里把这句放稳：这份先不动，再去取一份，两头都有。"
                f"你真的取回来了。{spot}上没有一头落空。"
            ),
            "success": (
                f"你留下一半{phrase}，把缺的那份记在自己头上。余下的那一半还在原处。"
            ),
            "failure": (
                f"你打算再去取，这一耽搁，{phrase}先出了事。{thing.ruined}。你补回来的那份，已经对不上。"
            ),
            "huge-failure": (
                f"你转身去补的空当，{phrase}不见了，{name}这边也空了。"
                f"你取回来的时候，{spot}上已经没有能用的。"
            ),
        },
    }
    where = f"{phrase}{seed.trigger.where}。"
    return {
        tier: where + text + _tail(seed, word, tier)
        for tier, text in bank[word].items()
    }


def _choice_solo(seed: EventInput, word: str) -> str:
    phrase = seed.thing.phrase
    stake = seed.stake
    lines = {
        "守正": f"守正：{phrase}先供这一头，{stake.use}。你的那一趟，随后再补。",
        "冷酷": f"冷酷：{phrase}你拿走。这一头先不管。",
        "热血": f"热血：{stake.guard}。{phrase}先给这一头。",
        "贪婪": f"贪婪：{phrase}归你。这一头的急，先放一放。",
        "厚德": f"厚德：{phrase}先不动。你再去取一份，两头都有。",
    }
    return lines[word]


def _choice(seed: EventInput, word: str) -> str:
    person = NPC
    phrase = seed.thing.phrase
    stake = seed.stake
    lines = {
        "守正": f"守正：{phrase}先供这一头，{stake.use}。{person}的份，你再补。",
        "冷酷": f"冷酷：让开。{phrase}你拿走，谁再出声就谁吃亏。",
        "热血": f"热血：{stake.guard}。{phrase}先给这一头，{person}，你的份我担。",
        "贪婪": f"贪婪：{phrase}归你。{person}要，拿别的来换。",
        "厚德": f"厚德：{phrase}先不动。你再去取一份，两头都有。",
    }
    return lines[word]


def render(seed: EventInput) -> dict:
    if seed.conflict != "夺宝":
        raise ValueError(f"还没有这种核心矛盾的写法：{seed.conflict}")
    if seed.company not in ("solo", "together"):
        raise ValueError(f"{seed.input_id()} 的人数不对")
    parts = [seed.place, seed.stake, seed.origin, seed.trigger]
    if seed.company == "together":
        if seed.person is None:
            raise ValueError(f"{seed.input_id()} 是多人事件，却没有人物")
        parts.append(seed.person)
    elif seed.person is not None:
        raise ValueError(f"{seed.input_id()} 是单人事件，不该再带人物")
    for part in parts:
        if part.thing_key != seed.thing.key:
            raise ValueError(f"{seed.input_id()} 的入参不是同一份物")
    together = seed.company == "together"
    background = background_of(seed) if together else background_solo(seed)
    title = seed.title()
    responses = []
    options = []
    for element, side, word in WORDS:
        texts = _outcomes(seed, word) if together else _outcomes_solo(seed, word)
        gain = _gain(seed, word)
        results = {
            tier: {
                "text": texts[tier],
                "cultivationFactor": FACTORS[tier],
                "cultivationGain": gain * FACTORS[tier],
            }
            for tier in TIERS
        }
        responses.append(
            {
                "element": element,
                "side": side,
                "word": word,
                "text": _choice(seed, word) if together else _choice_solo(seed, word),
                "results": results,
            }
        )
        options.append(
            {
                "text": _choice(seed, word) if together else _choice_solo(seed, word),
                "outcome": texts["success"],
                "cultivationGain": gain,
                "staminaCost": 10,
            }
        )
    event = {
        "id": f"matrix-{seed.input_id()}",
        "kind": seed.kind,
        "realm": seed.realm,
        "stage": seed.stage,
        "title": title,
        "location": seed.place.land,
        "weeks": seed.weeks,
        "baseGain": seed.base_gain,
        "text": background,
        "background": background,
        "performance": performance_of(seed) if together else performance_solo(seed),
        "responses": responses,
        "options": options,
        "together": together,
    }
    if together and seed.person is not None:
        event["npc"] = {
            "slot": NPC,
            "key": seed.person.key,
            "name": seed.person.name,
            "claim": seed.person.claim,
            "press": seed.person.press,
        }
    audit_script(event, seed.company)
    audit(event, seed)
    return apply_substitution(event)


def _swap(node, name: str):
    if isinstance(node, str):
        return node.replace(NPC, name)
    if isinstance(node, list):
        return [_swap(item, name) for item in node]
    if isinstance(node, dict):
        return {key: _swap(value, name) for key, value in node.items()}
    return node


def realize(event: dict, name: str) -> dict:
    """显示时才用。生成器不调用，避免把名字写进正文。"""
    if not name:
        raise ValueError("没有 NPC 名字可替换")
    out = dict(event)
    for key in ("title", "text", "background", "performance", "responses", "options"):
        out[key] = _swap(out[key], name)
    return out


def audit_script(event: dict, company: str) -> None:
    facing = json.dumps(
        {
            key: event[key]
            for key in ("title", "text", "background", "performance", "responses", "options")
        },
        ensure_ascii=False,
    )
    if company == "together" and NPC not in facing:
        raise ValueError(f"{event['id']} 的记录里没有{NPC}")
    if company == "solo" and NPC in facing:
        raise ValueError(f"{event['id']} 是单人事件，正文里却有{NPC}")
    for person in PEOPLE:
        if person.name in facing:
            raise ValueError(f"{event['id']} 的记录里写死了{person.name}")


def audit(event: dict, seed: EventInput) -> None:
    thing = seed.thing.name
    phrase = seed.thing.phrase
    together = seed.company == "together"
    if together:
        npc = event["npc"]
        if seed.person is None:
            raise ValueError(f"{event['id']} 缺少人物入参")
        if npc["slot"] != NPC or npc["name"] != seed.person.name or npc["key"] != seed.person.key:
            raise ValueError(f"{event['id']} 的 npc 字段没有对上入参")
        if seed.person.name in event["id"] or seed.person.name in event["title"]:
            raise ValueError(f"{event['id']} 的编号或标题写进了角色名")
    elif "npc" in event:
        raise ValueError(f"{event['id']} 是单人事件，不该有 npc 字段")
    background = event["background"]
    needles = [thing, seed.place.land, seed.place.spot, seed.stake.name, seed.origin.why]
    if together:
        needles.append(NPC)
        if seed.person is not None:
            needles.append(seed.person.claim)
    for needle in needles:
        if needle not in background:
            raise ValueError(f"{event['id']} 背景缺了「{needle}」")
    if together and seed.person is not None and seed.person.name in background:
        raise ValueError(f"{event['id']} 背景写进了角色名")
    beats = event["performance"]
    if len(beats) != 4:
        raise ValueError(f"{event['id']} 出演不是四段")
    for beat in beats:
        blob = beat["action"] + "".join(line["text"] for line in beat["lines"])
        if "你" not in beat["action"]:
            raise ValueError(f"{event['id']} 有一段行动没有你")
        if not any(line["speaker"] == "你" for line in beat["lines"]):
            raise ValueError(f"{event['id']} 有一段你没有开口")
        for line in beat["lines"]:
            if line["speaker"] not in ("你", NPC):
                raise ValueError(f"{event['id']} 的说话人不是你或{NPC}")
        if phrase not in blob and thing not in blob:
            raise ValueError(f"{event['id']} 有一段没提到{thing}")
    if not together:
        spoken = json.dumps(
            {"performance": beats, "responses": event["responses"], "options": event["options"]},
            ensure_ascii=False,
        )
        if "「" in spoken or "你说" in spoken:
            raise ValueError(f"{event['id']} 是单人事件，却写成了对人说话")
        for beat in beats:
            for line in beat["lines"]:
                if line["speaker"] != "你":
                    raise ValueError(f"{event['id']} 单人自语不该有第二个人开口")
    if len(event["options"]) != 5 or len(event["responses"]) != 5:
        raise ValueError(f"{event['id']} 选择不是五种走向")
    for option, response in zip(event["options"], event["responses"], strict=True):
        if response["word"] not in option["text"] or thing not in option["text"]:
            raise ValueError(f"{event['id']} 的{response['word']}选项没同时写上词和物")
        for tier, result in response["results"].items():
            if phrase not in result["text"]:
                raise ValueError(f"{event['id']} {response['word']}·{tier} 没写到{phrase}")
            if result["cultivationFactor"] != FACTORS[tier]:
                raise ValueError(f"{event['id']} 档位系数不对")
    audit_link(event, seed)


CAUSAL = (
    "顺着",
    "贴着",
    "渗进",
    "托起",
    "托到",
    "掀到",
    "顶到",
    "走到",
    "送进",
    "扑到",
    "烫到",
    "烫上",
    "落在",
    "落进",
    "回到",
    "收成",
    "压回",
    "挡住",
)


def audit_link(event: dict, seed: EventInput) -> None:
    """灵气必须从伸手之前写够的来路来。结算用的句子要和这一档对上。"""
    link = seed.link
    bridge = link.bridge
    if len(bridge) < 42:
        raise ValueError(f"{event['id']} 的来路太短，像是把灵气突然挂上")
    for needle in (seed.thing.name, seed.stake.name, "灵气"):
        if needle not in bridge:
            raise ValueError(f"{event['id']} 的来路没有写到{needle}")
    if not any(word in bridge for word in CAUSAL):
        raise ValueError(f"{event['id']} 的来路没有写明灵气怎么过去")
    if link.earned in bridge or link.missed in bridge:
        raise ValueError(f"{event['id']} 把结算句提前写进了来路")
    background = event["background"]
    if bridge not in background:
        raise ValueError(f"{event['id']} 的背景没有写下这段来路")
    if background.find(bridge) > background.find("你的手抬到一半"):
        raise ValueError(f"{event['id']} 的来路写在伸手之后")
    for sentence in (link.earned, link.missed):
        if len(sentence) < 16 or "灵气" not in sentence or seed.stake.name not in sentence:
            raise ValueError(f"{event['id']} 的结算没有把相关者和灵气写在一起")
    if link.earned in link.missed or link.missed in link.earned:
        raise ValueError(f"{event['id']} 做成和没做成写成了同一句")
    for response in event["responses"]:
        serves = response["word"] in SERVES
        for tier, result in response["results"].items():
            text = result["text"]
            if "灵气" not in text:
                raise ValueError(f"{event['id']} {response['word']}·{tier} 给了灵气，正文没写")
            done = serves and FACTORS[tier] >= 1
            if done:
                if link.earned not in text or link.missed in text or "只剩一点" in text:
                    raise ValueError(f"{event['id']} {response['word']}·{tier} 的正文不是做成")
            elif link.missed not in text or link.earned in text or "只剩一点" not in text:
                raise ValueError(f"{event['id']} {response['word']}·{tier} 的正文不是没做成")
            expected = _gain(seed, response["word"]) * FACTORS[tier]
            if result["cultivationGain"] != expected:
                raise ValueError(f"{event['id']} {response['word']}·{tier} 的灵气没有跟着正文走")


def attach_rewards(events: list[dict]) -> list[dict]:
    """炼气每条都掉本境功法。筑基、金丹各留两条。破境丹和回气丹各挂在一条炼气单人上。"""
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


def render_all(seeds: list[EventInput] | None = None) -> list[dict]:
    events = [render(seed) for seed in (seeds if seeds is not None else assemble())]
    backgrounds = [event["background"] for event in events]
    if len(backgrounds) != len(set(backgrounds)):
        raise ValueError("不同入参写出了同一段背景")
    bridges_used = []
    for key, (bridge, _earned, _missed) in LINKS.items():
        if bridge in bridges_used:
            raise ValueError(f"{key} 的来路和别的物重复")
        bridges_used.append(bridge)
        if not any(bridge in event["background"] for event in events):
            raise ValueError(f"{key} 的来路没有写进任何一条事件")
    counts: dict[tuple[str, str], int] = {}
    for event in events:
        key = (event["realm"], "together" if event.get("together") else "solo")
        counts[key] = counts.get(key, 0) + 1
    for realm in ("炼气", "筑基", "金丹"):
        if counts.get((realm, "solo")) != 20 or counts.get((realm, "together")) != 20:
            raise ValueError(f"{realm} 的单人/多人不是各 20：{counts}")
    if not any(event["id"] == PILL_ID for event in events):
        raise ValueError(f"没有破境丹那条：{PILL_ID}")
    if not any(event["id"] == HUIQI_ID for event in events):
        raise ValueError(f"没有回气丹那条：{HUIQI_ID}")
    return attach_rewards(events)
