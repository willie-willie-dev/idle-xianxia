#!/usr/bin/env python3
"""清空并重写故事线。历练池已改由 gen-realm-events.py 写出 lianxi-300.json。

一次运行只写 out/storyline-chains.json。不要再写 lianxi-100.json。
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

# 每件事自己的现场。键是标题去掉阴面后缀后的名字。
TITLE_SCENES = {
    "松下听风": "松针落在膝上，风从枝叶的缝里挤下来，一阵比一阵轻。你坐着没动，先分辨哪一阵是山风，哪一阵是灵气贴着树皮自己在走。树荫把肩罩住，袖口却还是凉的，风没有停的意思。",
    "松风残页": "一页残纸卡在松根下，边角被风吹得直颤，字只剩半行。你按住它，松涛一起，纸就想从指间溜走。墨是淡的，读得清的只有几个字，再晚一会儿就要被风带走。",
    "废阵残纹": "石面上的阵纹断在半截，断口还往外渗着一点余热。你蹲下去，指腹顺着还能看清的那几笔走，灰被蹭开，露出底下更深的一道刻痕。阵心是空的，风从缺口里灌进来。",
    "夜雨问道": "雨把屋檐敲得很密，对面的人把茶推过来，却不先开口。你看着雨线从门槛外斜进来，问题已经到了嘴边，茶还是烫的，这一问问出去就收不回来。",
    "石室旧籍": "石室里只剩一盏将尽的灯，架上的残卷边角都脆了。你抽出一本，纸屑落在腕上，字有的清楚，有的已经被潮气吃进去。灯花跳了一下，你得决定读到哪里为止。",
    "渡口茶摊": "渡口的茶摊只支着半面席，河风把茶沫吹到碗沿上。船还没到，摊主用竹筷敲了敲灶，问你是坐下等，还是把这一盏喝完就走。对岸的人影在雾里只剩一个轮廓。",
    "兽径迷雾": "兽径进了雾里就只剩半步远的泥印，两边的树干上有新的抓痕。你站住，听得见前面有东西踩断细枝，回头的路也在慢慢合上。雾是湿的，贴在脸上不散。",
    "钟声未绝": "钟声从殿后传来，一声还没落尽，下一声又起。石阶被露打湿，殿门虚掩着，里面没有人声，只有钟绳还在轻轻晃。你站在阶下，这一记钟把去留问了出来。",
    "药炉将熄": "炉火只剩一层红壳，药香已经淡了，锅沿上结着一圈将干的沫。你掀开一条缝，热气扑到眉心，炭在底下轻轻响。这一炉再不管，就要在你眼前熄掉。",
    "山坡采药": "坡上的药露还没干，叶背贴着你要找的那种细纹。竹篓是空的，旁边已经有人采过一截，断茎还在渗汁。再往上，雾把后半坡挡住了，你看得到的只有脚下这一片。",
    "涧边挑水": "涧水比昨日浅，扁担靠在石上，桶是干的。你舀起一瓢，水里有细沙，得等它沉一沉才能入桶。上游有人在洗药，水线一下一下地晃，今日能挑多少，看你肯在这里站多久。",
    "山门守夜": "山门的灯只剩一豆，更鼓刚过，石阶下没有人。你把灯芯挑高一点，风立刻又压回来。远处林子里响过一声，分不清是兽还是落枝，这一班夜还长。",
    "坊市赶集": "坊市的摊已经摆开，要买的东西散在三条巷子里，价钱写在木牌上，有的被人用手擦过。你袖里的灵石只够一部分，人来人往，这一趟得自己排个先后。",
    "洞府洒扫": "洞府地面积了一层细灰，蒲团上落着从石缝里进来的沙。你把扫帚拿起来，灰一起，案上的茶盏里也漂进一点。打坐的那一块还干净些，角落里的灰已经积成薄薄的边。",
    "经阁抄页": "经阁把缺的那一页摊在你面前，墨是新磨的，字却有几处被前人涂改过。窗没关严，风吹得纸边翘起。你按住纸角，今日能抄多少，取决于你肯在这里坐到什么时候。",
    "药圃除草": "药苗刚冒出土，杂草比它们高一截，根缠在一起。你蹲下去，分得清哪一株是药、哪一株不该留。土还是湿的，拔快了会把药苗一起带起来，这一畦要一株一株看。",
    "溪边洗砚": "溪边的石头被水磨得很平，砚上还沾着昨日的墨。你把砚斜过去，墨线顺着水走，石心慢慢露出来。上游有人洗笔，水是淡灰的，你得挑一块干净的地方。",
    "洞府灵脉": "洞壁里有一条灵脉在跳，热从石缝里挤出来，地面的沙被烘得发干。你把手按上去，脉像是在等人决定：是在这里布阵住下，还是封上洞门继续往前走。",
    "金丹初转": "金丹在识海里自己转了一圈，慢，而且沉。洞府安静得能听见石壁里的水响。它还没有稳住，你得决定是温养着等它，还是用剑意逼它再快一分。",
    "三宗会盟": "请柬放在剑匣上，三宗的印都还没干。门外有人等回音，洞里的剑却刚擦完。去，就能看见他们把秘境的名额推到谁面前；不去，这扇门今天就会关上。",
}

# 每件事自己的三个做法：做满、做一部分、记下后离开。修为档位仍由境界决定。
CHOICES = {
    "松风残页": (
        ("按住残页，把剩下的字读完", "你按住残页把剩下的字读完，风再来的时候，那半行已经记在心里。"),
        ("只看清最上面的一行", "你只看清最上面的一行，其余的被风卷走，人没有去追。"),
        ("夹进袖里，回到树外再读", "你把残页夹进袖里，走到树外才展开，字还在，松涛已经远了。"),
    ),
    "松下听风": (
        ("坐到风停，把呼吸听完", "你坐到松风自己停下来，呼吸一寸寸跟上去，经脉里多了一丝凉。"),
        ("听过三阵就起身", "三阵风过你就起身，松涛还在耳边，人已经走上石阶，松针仍往膝上落。"),
        ("只在树下站一会儿", "你在树下站了一会儿，风声按原样记在心里，人先离开了松荫。"),
    ),
    "废阵残纹": (
        ("顺着残纹把阵补上", "你沿着还能看清的纹路把阵补完，断口合上时，石面轻轻热了一下。"),
        ("只描能看清的那几笔", "你只把看得清的几笔描完，其余的断纹留在石上，人已经站直。"),
        ("拓下纹路，人先离开", "你拓下残纹，纸上的墨还湿着，人先离开了这座空阵，石面重新凉了。"),
    ),
    "夜雨问道": (
        ("在雨里把问题问完", "你把问题在雨里问完，对方答到最后一句，茶已经凉了，雨却没有停。"),
        ("问一句，听一句就走", "你只问了一句，听完那一句回答，便冒雨离开了屋檐，屋檐还在滴水。"),
        ("把雨声记下，改日再问", "你没有问出口，只把这场雨和那个空位记下来，改日再来。"),
    ),
    "石室旧籍": (
        ("把残卷逐页读完", "你把残卷逐页读完，灯油见底时，缺的那几行已经进了心里。"),
        ("只抄还看得清的几行", "你只抄下还看得清的几行，其余的页被潮气黏住，你没有硬揭。"),
        ("合上书，记下架上的位置", "你合上残卷，记下它在第几格，人先退出了石室，灯在身后灭了。"),
    ),
    "渡口茶摊": (
        ("坐下来，把这盏茶喝完", "你坐下来把这盏茶喝完，船到的时候，碗已经空了，人也听完了渡口的话。"),
        ("只听半盏茶的工夫", "半盏茶的工夫你就起身，听到的那半截话还停在耳边，渡口的风仍旧往碗里灌。"),
        ("放下茶钱，先过河", "你放下茶钱，没有坐下，先上了船，把摊上的话留在岸这边。"),
    ),
    "兽径迷雾": (
        ("沿着兽径把雾走穿", "你沿着兽径把雾走穿，出来时衣襟全湿了，回头已经看不见来路。"),
        ("走到能看见回头路为止", "你走到还看得见回头路的地方就停住，雾在前面自己翻着。"),
        ("在树皮上做记号，退回", "你在树皮上刻了记号，人退回雾外，这条兽径留到下次再走。"),
    ),
    "钟声未绝": (
        ("跟着钟声走到殿前", "你跟着钟声走到殿前，门里没有人，钟绳停的时候你还站在那里。"),
        ("听完这一记就回头", "这一记钟刚落，你就转身下阶，余音还在石壁之间，殿门仍关着。"),
        ("记下钟点，先不入殿", "你记下钟点，没有进殿，人先离开了湿台阶，钟绳还在身后轻轻晃。"),
    ),
    "药炉将熄": (
        ("添炭，把这一炉守到成", "你添了炭，守到药香重新浓起来，开炉时热气直扑到脸上。"),
        ("只把将熄的火拨旺一点", "你只把将熄的火拨旺一点，炉还要再等，人已经先去洗手。"),
        ("记下火候，盖上炉盖离开", "你记下这时的火候，盖上炉盖，人先离开了药室，药香在身后淡下去。"),
    ),
    "山坡采药": (
        ("把这坡该采的都采满", "你把这坡认得出的药都采进篓里，断茎的汁干在指上，篓沉得压肩。"),
        ("只采认得出的那几种", "你只采了认得出的几种，其余的叶子留在坡上，篓还轻。"),
        ("记下药位，明日再来", "你记下这几丛药长在哪块石头下，空篓提着，人先下了坡。"),
    ),
    "涧边挑水": (
        ("挑满两桶，一滴不洒", "你等沙沉下去，挑满两桶走上石阶，桶里的水一滴没洒。"),
        ("只挑一桶够今日用的", "你只挑了一桶够今日用的，另一只桶空着，扁担仍旧是斜的。"),
        ("记下水位，空桶先回", "你记下今日的水位比昨日浅了多少，空桶提着先回去了。"),
    ),
    "山门守夜": (
        ("守到天明，一更不缺", "你守到天色发白，灯油尽了，石阶上的夜也尽了，一更都没有缺。"),
        ("守过最暗的那一更", "最暗的那一更你守完了，后面的更次交给了来接班的人，灯还亮着。"),
        ("把异常记下，交给下一班", "你把林子里那一声和灯灭的时刻记下，人交给下一班，先回去了。"),
    ),
    "坊市赶集": (
        ("把要买的一样样问完", "你把要买的东西一样样问完价，该买的都进了袖里，人也在散集前离开。"),
        ("只成交眼下缺的那一件", "你只成交了眼下缺的那一件，其余的价钱记在心里，没有再掏灵石。"),
        ("记下价钱，空手离开", "你把几家的价钱都记下，一件没买，人先挤出了坊市，市声还在身后。"),
    ),
    "洞府洒扫": (
        ("从里到外扫到能见石纹", "你从里扫到外，石纹重新露出来，蒲团上的沙也倒进了洞外。"),
        ("只清出打坐的那一块", "你只清出打坐的那一块，角落的灰还在，人已经在干净处坐下。"),
        ("记下积灰的角落，先停手", "你记下哪几个角落积灰最厚，扫帚放下，今日先停手。"),
    ),
    "经阁抄页": (
        ("把这一卷抄到最后一页", "你把这一卷抄到最后一页，墨干的时候，窗纸上的光已经偏了。"),
        ("只抄还缺的那几行", "你只补上还缺的那几行，其余的页按原样留在经阁，墨还没干。"),
        ("夹上书签，今日先合上", "你夹上书签，把卷合上，人先离开了经阁的窗，窗外的光已经斜了。"),
    ),
    "药圃除草": (
        ("把圃里的杂草拔干净", "你把这一畦的杂草拔干净，药苗一根没伤，手上全是泥。"),
        ("只拔压住药苗的那些", "你只拔了压住药苗的那些草，其余的留到它们再长高一点。"),
        ("记下哪一畦最密，改日再来", "你记下最密的是哪一畦，手在溪边冲过，人先离开了药圃。"),
    ),
    "溪边洗砚": (
        ("把砚洗到能照见人", "你把砚洗到石心能照见人，墨线顺着溪水走远，砚凉得贴手。"),
        ("只冲去面上那层墨", "你只冲去面上那一层墨，砚心还是深的，人已经把砚收好。"),
        ("记下水痕，砚先搁回石上", "你记下溪水今日的水色，砚先搁回干石头上，人站了起来。"),
    ),
}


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


# 现场再补一句只属于这件事的收束，避免用同一段补白把正文垫到一百字。
SCENE_TAILS = {
    "松风残页": "你把纸角按紧，松风却还在往外扯这半页纸。",
    "松下听风": "你没有起身，松风也没有要停的意思。",
    "废阵残纹": "缺口里的风一时收不住，残纹还在发烫。",
    "夜雨问道": "雨声把这一问拖得很长，茶面上起了一层细纹。",
    "石室旧籍": "灯花又跳了一下，残页的边更脆了。",
    "渡口茶摊": "船还没靠岸，碗里的茶已经凉了半边。",
    "兽径迷雾": "回头的脚印正在被雾一点点地抹干净。",
    "钟声未绝": "钟绳还在轻轻晃，殿里仍然没有人应。",
    "药炉将熄": "炭又响了一声，红壳随即又暗下去了一点。",
    "山坡采药": "竹篓还是空的，露水已经沾满了袖口。",
    "涧边挑水": "扁担仍靠在石上，两只桶的桶底都是干的。",
    "山门守夜": "灯豆被风压得很低，这一班夜还远远没有过去。",
    "坊市赶集": "木牌上的价钱被人用手指又擦去了一遍。",
    "洞府洒扫": "扫帚就放在手边，细灰还在往下落。",
    "经阁抄页": "墨在砚里慢慢浓起来，纸边却仍旧翘着。",
    "药圃除草": "药苗在草丛里只露出一点点尖。",
    "溪边洗砚": "墨线还没有走远，砚心只露出一半来。",
    "洞府灵脉": "灵脉还在一下下地跳，脚下的沙被烘得发烫。",
    "金丹初转": "这一圈转完，洞府仍旧安静得像里面没有人在。",
    "三宗会盟": "门外的人还站着，剑匣上的请柬没有动。",
}


def scene_text(realm: str, stage: str, title: str, nth: int) -> str:
    del nth
    base = title.split("·", 1)[0]
    body = f"你在{realm}{stage}遇上「{title}」。{TITLE_SCENES[base]}{SCENE_TAILS[base]}"
    if not 100 <= len(body) <= 200:
        raise SystemExit(f"{title} 正文 {len(body)} 字，不在 100–200")
    return body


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
    base = title.split("·", 1)[0]
    spec = CHOICES[base]
    gains = (gain, light, hold)
    options: list[dict] = []
    for index, (label, result) in enumerate(spec):
        option: dict = {
            "text": label,
            "cultivationGain": gains[index],
            "outcome": f"你选了「{label}」。{result}",
        }
        if index == 0 and grant is not None:
            option["grants"] = ["@realm"]
        if index == 2:
            option["plotFlag"] = f"记下{title}"
        if not 40 <= len(option["outcome"]) <= 200:
            raise SystemExit(f"{title} / {label} 结果 {len(option['outcome'])} 字")
        options.append(option)
    return options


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
    anchors = {"lianqi-01", "lianqi-03", "zhuji-01", "jindan-01", "jindan-04"}
    by_title: dict[str, tuple[str, ...]] = {}
    for item in events:
        if item["id"] in anchors:
            continue
        base = item["title"].split("·", 1)[0]
        labels = tuple(option["text"] for option in item["options"])
        if base not in CHOICES:
            raise SystemExit(f"{item['id']} 没有自己的选项：{base}")
        previous = by_title.get(base)
        if previous is not None and previous != labels:
            raise SystemExit(f"{base} 的选项前后不一致")
        by_title[base] = labels
    firsts = [labels[0] for labels in by_title.values()]
    if len(firsts) != len(set(firsts)):
        raise SystemExit("不同事情的第一选项重复了")
    banned = {"仔细做完，不留尾巴", "只做该做的那一部分", "记下经过，先退开"}
    for item in events:
        for option in item["options"]:
            if option["text"] in banned:
                raise SystemExit(f"{item['id']} 还在用通用选项")


def main() -> None:
    events = build_events()
    check_events(events)
    chains = build_chains()
    check_chains(chains)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "storyline-chains.json").write_text(
        json.dumps(chains, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print("历练池改由 gen-realm-events.py 写入 lianxi-300.json，这里只重写故事线")
    print(f"故事线 {len(chains['sequences'])} 条")
    for sequence in chains["sequences"]:
        names = " → ".join(beat["plotType"] for beat in sequence["beats"])
        print(f"  {sequence['id']} {sequence['entityName']}（{sequence['form']}）：{names}")


if __name__ == "__main__":
    main()
