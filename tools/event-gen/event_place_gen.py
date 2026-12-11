"""事件地点生成。

比灵地再小一层：火山下面的热泉边，不是整座火山。
一条地点只留几条特点。特点不分类。
热泉边仍按看得见的特点铺奇景。
其余地点的顺序是：先由地址收成四个属性，再按小说的方式把每个特点写成两三句。

运行本文件会重写 event-place-lib.js，供调整页和事件拼接读取。
奇遇的展开句若已由 encounter_prose_gen.py 写入 out/encounter-prose.json，这里用那些句子盖过原文。
"""

from __future__ import annotations

import json
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LIB_PATH = ROOT / "event-place-lib.js"
PROSE_PATH = ROOT / "out" / "encounter-prose.json"


@dataclass(frozen=True)
class Trait:
    """一处看得见的特点。seen 是它发生的样子，limit 是它停住的地方，aside 是旁边并没有跟着发生的事。"""

    seen: str
    limit: str
    aside: str


@dataclass(frozen=True)
class EventPlace:
    name: str
    land: str
    spots: tuple[str, ...]
    traits: tuple[Trait, ...]


def _sentence(*parts: str) -> str:
    body = "。".join(part.strip("。") for part in parts if part.strip("。"))
    return body + "。"


def wonder_lines(traits: tuple[Trait, ...]) -> list[str]:
    """奇景。每条特点两句，按特点的顺序接上。"""

    lines: list[str] = []
    for trait in traits:
        lines.append(_sentence(trait.seen, trait.limit))
        lines.append(_sentence(trait.aside))
    return lines


def generate(place: EventPlace) -> dict:
    return {
        "name": place.name,
        "land": place.land,
        "spots": list(place.spots),
        "traits": [trait.seen for trait in place.traits],
        "奇景": wonder_lines(place.traits),
    }


EVENT_PLACES = (
    EventPlace(
        name="热泉边",
        land="火山",
        spots=("热泉边", "热泉石沿"),
        traits=(
            Trait(
                "白雾贴着湿石往石沿翻",
                "走到干火石这一侧就停住，不再往前",
                "槽外的干石上没有雾，石面也没有被雾打湿",
            ),
            Trait(
                "一滴水落上干火石",
                "石缝里的火气立刻把它逼开，激起一蓬白汽",
                "干石上留不住这滴水，水星不在烫石上停留",
            ),
            Trait(
                "火灵气贴在烫石这一层",
                "不漫进槽里的水，也不升到雾上面",
                "泉里的水仍是水，热只留在干石上",
            ),
        ),
    ),
)


# 顺序：地址 → 四个属性 → 每个属性再展开描述。
TRAIT_COUNT = 4
ADDRESS_FIELDS = ("灵气落处", "寻常气象", "地脉异象", "地气忌讳")
# 展开按这段话来写：先保证文字完整，再把特点落在这个地点上。
PROMPT = (
    "以小说的方式描写这个特点。"
    "用两到三个句子写成一小段，先保证文字本身完整。"
    "可以适当加入想象，把特点落在这个地点上。"
)



def _clauses(text: str) -> int:
    return len([part for part in text.split("。") if part.strip()])


def _pieces(text: str) -> list[str]:
    """地址里的一段拆成短句。顿号不拆，避免把一个说法拆碎。"""

    pieces: list[str] = []
    for sentence in text.replace("；", "。").split("。"):
        for clause in sentence.split("，"):
            clause = clause.strip()
            if clause:
                pieces.append(clause)
    return pieces


@dataclass(frozen=True)
class Address:
    """地址本身。只带这块地方已有的记录，不带展开句。"""

    name: str
    land: str
    spots: tuple[str, ...]
    fields: tuple[tuple[str, str], ...]


def load_addresses() -> tuple[Address, ...]:
    script = (
        "const fs=require('fs');const vm=require('vm');"
        "const code=fs.readFileSync('place-item-lib.js','utf8');"
        "const sandbox={};vm.createContext(sandbox);"
        "vm.runInContext(code+'\\nglobalThis.__places=places;', sandbox);"
        "process.stdout.write(JSON.stringify(sandbox.__places));"
    )
    raw = subprocess.check_output(["node", "-e", script], cwd=ROOT, text=True)
    places = json.loads(raw)
    rows = []
    for land, place in places.items():
        rows.append(Address(
            name=place["spot"],
            land=land,
            spots=(place["spot"],),
            fields=tuple((key, value) for key, value in place["attrs"]),
        ))
    return tuple(rows)


def attributes_from(address: Address) -> list[dict]:
    """先由地址生成四个属性。每个属性只有一句。"""

    fields = dict(address.fields)
    attributes = []
    for pos, key in enumerate(ADDRESS_FIELDS, start=1):
        if key not in fields:
            raise ValueError(f"{address.name} 的地址里没有{key}")
        pieces = _pieces(fields[key])
        if not pieces:
            raise ValueError(f"{address.name} 的{key}是空的")
        attributes.append({
            "pos": pos,
            "source": key,
            "text": "，".join(pieces),
            "note": f"这个特点先由地址「{address.name}」的{key}定下。展开以小说来写，每份两三句，先保证文字完整，可以适当想象。",
            "pieces": pieces,
        })
    if len(attributes) != TRAIT_COUNT:
        raise ValueError(f"{address.name} 应生成四个属性")
    return attributes


def narrate(place: str, key: str) -> tuple[str, str, str]:
    """按 PROMPT 写出三份展开。每份是两三句完整的话。"""

    samples = NARRATIONS[place][key]
    if len(samples) != 3 or len(set(samples)) < 3:
        raise ValueError(f"{place} 的{key}要有三份不同的展开")
    for sample in samples:
        count = _clauses(sample)
        if count < 2 or count > 3:
            raise ValueError(f"{place} 的{key}这份展开不是两三句：{sample}")
        if sample.startswith(("人", "谁")):
            raise ValueError(f"{place} 的{key}不要以「人」起头，拼在一起会重复：{sample}")
    return samples


NARRATIONS = {
    "热泉石沿": {
        "灵气落处": (
            "热泉石沿底下埋着一条往外泄的火脉，热气从石腹里一股一股往上顶。火灵气走到石沿这一层就贴住干石，并不漫进槽里的水。槽中仍是一汪水，只在边上被这股热映得发亮。",
            "石沿上的干石先发烫。火灵气就贴在这一层，热从石腹升上来，到了石沿便不再往前，槽里的水接不住它。",
            "石沿这一层像被火灵气捂住。热从石腹里慢慢顶上来，贴着干石走，到了槽边就停住，不往水里去。",
        ),
        "寻常气象": (
            "山道走到石沿就断了。硫磺热风贴着面颊吹过来，泉眼在槽底一下一下地咕嘟，白雾从湿石上翻起来，走到边上又被热风托住。",
            "干石与湿石交界处，热风里带着硫磺气。泉眼每咕嘟一声，便有一团白雾贴着湿石翻起，火气仍只贴着这一面。",
            "白雾从湿石上翻起，到了石沿边上便被热风托住，散不开，也落不下去。泉眼还在底下咕嘟，这处天天都是这样。",
        ),
        "地脉异象": (
            "石缝里的火气把雾和水汽都隔在湿石一侧。干火石上看不见一颗水星，连雾气走到这边也沾不上，只在交界处断成一条。",
            "白雾翻到石沿就停住。火气从石缝里出来，把水汽挡回湿石那一边，干石这一侧始终是干的，连潮印都不留。",
            "干火石的石面上不落水星。雾只能在湿石上翻，石缝里的火气像一道热的界，不让它过来。",
        ),
        "地气忌讳": (
            "一滴水要是落上干石，地火立刻把它逼开。水星停不住，只激起一蓬白汽，随即散了，石面还是原来的干。",
            "干石上留不住水。水星刚落下，石缝里的火气就把它顶起来，变成一蓬白汽，热风一卷，什么也不剩。",
            "水洒上干火石，并不渗进去。地火马上把它逼开，白汽腾起，石面随即又干了。",
        ),
    },
    "断脉石台": {
        "灵气落处": (
            "断脉石台原是一块庚金成脉的矿地。金灵气嵌在石壁里，凉意里带着锋，金气从断口往外渗，顺着金线连着里面的石脉，并不散成雾。",
            "断口外先扑来一股凉气。那是从缝里渗出的金气，又凉又带锋，金线还连着石脉，在缝外停成一线。",
            "断口上渗出的金气凉得发锋。它不往台上铺开，只顺着金线连着里面的石脉，在缝外停着，不成雾。",
        ),
        "寻常气象": (
            "石台面平整，踏上去是凉的，不积水，也不长土。石脉深处偶尔传来一声轻磕，像这条脉还在自己响。",
            "石台面对着那道还连着金线的断口。凉气扑面，过了一会儿，石脉里又轻轻磕了一声，台上除此以外没有别的动静。",
            "台上不积水，也不发热，正好歇脚。只有凉气贴着台面，和石脉里那一声时有时无的轻磕。",
        ),
        "地脉异象": (
            "断口上的金屑停在原处，并不往台下掉。它们像还连着里面的脉，风从台边过，也吹不走一粒。",
            "金屑本该顺着断口落下去，却停在缝边。金线把它们留在那里，像这块脉没有真正断开。",
            "靠近断口，金屑仍一动不动。它们停在原处，不往台下掉，凉气倒先漫出来。",
        ),
        "地气忌讳": (
            "断口要是被硬磕，金屑就顺着脉往里回缩。凉气也在同一息里抽走，缝外只剩一阵空，断口像忽然闭住了。",
            "断口经不起硬磕。金屑缩回石脉里，渗在外面的凉气跟着抽尽，缝边再没有刚才那一线。",
            "器物磕上断口，金屑并不落下。它们顺着脉退回去，凉气也一起抽走，石上只剩原来的凉。",
        ),
    },
    "雾林浅径": {
        "灵气落处": (
            "雾林浅径里，木气沉在浅雾中，只肯养到雾线为止。木灵气压在膝下这一层，草木清气也沉在这里，树干却还露在雾上，上半截照得见。",
            "浅径上的雾只齐到膝。膝下是草木清气和木灵气，踩进去是软软的一层，膝上的树干露在雾外，并不把这股气带上去。",
            "树干从雾里伸出来，上半截照得见枝叶。木灵气并不跟着升上去，它压在膝下这一层雾里，只养到雾线为止。",
        ),
        "寻常气象": (
            "这条径走得通。落叶铺在雾下，脚踩上去是软的，叶与叶在雾里轻轻相碰，声音很近，并不传到雾线以上。",
            "雾线这一步，膝下是雾，眼前的树干还看得见。雾下的落叶随着脚步轻轻相碰，一声一声都留在这一层里。",
            "雾下铺着一层落叶，踩上去发软。林里潮，没有热风，叶子在雾里相碰，这条径就这样安静地走得通。",
        ),
        "地脉异象": (
            "树干上的青只长到雾线。雾线以上的皮是干的，青苔到了那一条就停住，像在树干上横切了一道。",
            "雾线像画在树上。青苔顺着湿气长上来，一过这条线，树皮就干了，不再发青，木气也不再往上。",
            "树上的青苔齐着膝上的雾线切断。线以上只剩干皮，青只肯留在雾里的那一段。",
        ),
        "地气忌讳": (
            "雾线以上去采气，木气并不跟着走。树干上只剩干皮，雾下的那一层清气留在原地。",
            "木气只肯留在膝下的雾里。越过雾线去采，它不跟上来，树上也只有干皮。",
            "过了雾线再伸手，摸到的是干皮。木气停在雾下，不随人往上，雾线以上连一点潮都不肯跟来。",
        ),
    },
    "泉井石栏": {
        "灵气落处": (
            "这口泉井是水脉汇成的。水灵气托着水面，水气只停在石栏以内，并不漫出栏外。井口却不停地涌上凉气。",
            "凉气先从井口漫到石栏上。栏内的水气仍停在原处，水面被托着，不肯漫出来。",
            "水面平静地停在栏口下方。水气不往栏外走，只有凉气从井里升上来，在栏边散开。",
        ),
        "寻常气象": (
            "井水只在栏内拍着石头，一下一下，并不溅到栏外。石栏外的干石上放着汲水的桶，水气仍只停在栏内。",
            "石栏旁，桶还留在干石那一侧。栏内的水声很近，水只拍栏内的石，不来沾桶。",
            "干石上放着汲水的桶，石栏仍是干的。井水在栏内拍石，凉气从井口上来，桶却还是干的。",
        ),
        "地脉异象": (
            "水面始终停在同一条线上，不多也不少。偶有水珠溅出栏外，不多时又回到井里。",
            "井口的凉气上来时，水面也不升高。它像被一条看不见的线托住，溅出去的水珠还会自己回到井中。",
            "水珠落在栏外的干石上，停不住。它们回到井里，水面依旧停在原来那一条线上。",
        ),
        "地气忌讳": (
            "水一旦离开这口井，就留不久。超过一刻，它会自己回到井里，像被水脉收回去。",
            "溅出的水珠尚且要回到井中。被人带走的水若超过一刻，也会从桶里回到井里。",
            "水要是被提走，走得稍久，就从桶里消失，回到井里。水面仍停在那一条线上，像不曾少过。",
        ),
    },
    "干裂土坪": {
        "灵气落处": (
            "干裂土坪是一块戊土沉实的旱坪。土灵气压在裂缝里，不收水，日头直接晒在干土上，地上蒸不出一丝潮气。",
            "日头晒着整片土坪，土上没有水气。土气是干的，都沉在那些裂缝里，走过时，热从缝里往上扑。",
            "坪上的土发干发烫。裂缝里压着土灵气，它不收水，也不把潮气放出来，日头就这样直接晒在土上。",
        ),
        "寻常气象": (
            "坪是平的，走在上面不陷。裂缝都是旧的，边沿已经被晒圆了，土块偶尔轻响一声。",
            "两条裂缝中间还留着一块整土，踩上去不往下陷。周围的缝边沿圆钝，像早已裂开，又被日头晒了很久。",
            "旧缝在脚下伸出去，边沿是圆的。这一片土承得住人，走过去并不陷，也没有水气来软它。",
        ),
        "地脉异象": (
            "裂缝看着深，缝底仍是干土。水倒进去并不往下渗，停一会儿就从缝里退出来，在缝口亮一下，随即又浅了。",
            "水倒进缝里，也不肯住下。干土把它顶回来，水沿缝壁退出来，缝底还是干的，这缝从来不收水。",
            "缝底没有潮。倒下去的水在缝里停不住，慢慢退出来，晒过的土一点也不肯收它。",
        ),
        "地气忌讳": (
            "往缝里灌水是没用的。土气把水顶出来，水渗不进去，只在缝口晃一晃，又被日头晒浅。",
            "水一进裂缝，就被里面的土气顶回来。它渗不进干土，仍回到地上，在日头底下慢慢浅下去。",
            "连灌几次，缝底还是干土。水被土气顶出来，在缝边积成一小滩，随即又浅下去，地上仍是原来的旱。",
        ),
    },
    "无影谷口": {
        "灵气落处": (
            "无影谷口铺着空灵气。光还在天上，影子和回声却留不住，脚下的空气不冷不热，也不聚成风，只停在这一片。",
            "谷口的风没有聚起来。空气停在脚下这一片，不冷也不热，光仍照着，影子却不跟进来。",
            "谷口的空气停在脚边，不往身上推，也不往石壁上撞。它不冷不热，只是停着，这一处本来就没有风。",
        ),
        "寻常气象": (
            "谷口没有路标，也没有风来指路。走进去，脚步不带回声，像踩在空处，石壁看着近，声音却不从壁上回来。",
            "还有光的这一侧，影子留在谷外。再往里一步，脚步声就散了，不再回来，谷口仍旧没有路标。",
            "石壁看着很近。走过去，脚步并不从壁上回来，四周连风也没有，谷口仍是原来的空。",
        ),
        "地脉异象": (
            "日头明明在天上，脚下仍没有影子。出一声，那一声就散在谷里，并不从石壁回来，光还在，影和回声都留不住。",
            "光停在身上，影子却留不下来。声音也一样，出口就散，石壁近在眼前，也不肯把声音送回。",
            "在谷口举起手，地上仍没有影子。开口叫一声，声音散开，不从对面的石壁回来，日头却还照着。",
        ),
        "地气忌讳": (
            "在谷里出声，声音落不到实处。找影子也一样，日头还在，脚下仍是空的，什么都停不住。",
            "要在这里找影子，只能看见光，看不见影。出声也一样，话出口就散了，落不到石上。",
            "影子和回声都不肯在谷里停。出声，或低头去找影子，都落不到实处，谷口仍只剩光。",
        ),
    },
    "乱石滩": {
        "灵气落处": (
            "乱石滩是五行不歇的乱地，同一处气机不停在一种上。混沌气在石缝里对旋，热和凉挨在一起，谁也不肯单独停住。",
            "石缝里的气自己对旋着。这一边热，紧挨着的那一边凉，气还没被认清，它已经又转了过去。",
            "石缝里一边发烫，一边发凉。混沌气就在缝里转，热和凉贴在一处，并不分成两片天气。",
        ),
        "寻常气象": (
            "滩上走得过，石头会动一点，还不至于把脚卡住。石与石相碰，没有固定的节奏，一声远一声近。",
            "两块还没换过的石头中间，脚下这一息是稳的。旁边的石头仍在轻轻相碰，节奏一下一下地变，并不踩着同一个拍子。",
            "脚下的石头暂时不动。四周的石块却在碰，没有整片的天气，也没有固定的拍子，滩还是走得过去。",
        ),
        "地脉异象": (
            "同一块石头，这一息摸着是热的，下一息就凉了。石缝里的雾也跟着换颜色，两色交替，不停在一种上。",
            "按住一块石头，热气还在掌下，下一息就换成凉。雾的两色也在这时候换过去，这块石头自己换了冷热。",
            "雾色一变，石头的冷热也变。没有一块石头肯把这一息的热留到下一息，滩上的气就这样不停地换。",
        ),
        "地气忌讳": (
            "按一种属性在这里采气，下一息属性就换了。刚采到的那一口留不住，散回石缝里，热和凉仍挨在一起对旋。",
            "按着热去收，下一息石头已经转凉。那口热气留不住，混沌气又对旋起来，刚收住的那一口也散了。",
            "采进来的气停不到一刻。属性一换，它就从手里散掉，石缝里的热和凉仍挨在一起。",
        ),
    },
}


NEAR_MODES = ("直接", "绕一笔", "现身")
# 地名和灵地名字两边都会出现，不算特点被提前说了一遍。
PLACE_SKIPS = (
    "热泉石沿", "断脉石台", "雾林浅径", "泉井石栏", "干裂土坪", "无影谷口", "乱石滩",
    "火山", "金脉", "青林", "灵泉", "厚土", "空寂", "混沌",
)
# 附近只把人带到这一处，并点出名字。后面四段才写特点，附近里不复用那些说法。
NEARBY = {
    "热泉石沿": (
        "火山内侧的坡上开着一处泉沿，名字是热泉石沿。",
        "山道收到坡里就断了。断处这一边，叫做热泉石沿。",
        "坡道转过一道弯，这处泉沿才露出来。它叫热泉石沿。",
    ),
    "断脉石台": (
        "金脉中段有一块平石对着矿口，就是断脉石台。",
        "矿道走到中段，前面让出一块平地。这块平地是断脉石台。",
        "矿口的光先落到脚下。这块平石叫断脉石台。",
    ),
    "雾林浅径": (
        "青林边上有一条能走进去的浅径，叫雾林浅径。",
        "林子收到边上，路也浅了下来。这条路叫雾林浅径。",
        "林边的路原先看不清。走近了才知道它叫雾林浅径。",
    ),
    "泉井石栏": (
        "灵泉汇到一处，井口围着一圈石，就是泉井石栏。",
        "水脉收到这里，收成一口井。井口这圈石叫泉井石栏。",
        "汇水的地方先看见一圈石。走近才知道它是泉井石栏。",
    ),
    "干裂土坪": (
        "厚土中央有一片平地，名叫干裂土坪。",
        "土路走到尽头，荫也没了。尽头这片平地是干裂土坪。",
        "走到平地中央，脚下的地才显出名字。这里是干裂土坪。",
    ),
    "无影谷口": (
        "空寂靠外的一道口子，叫做无影谷口。",
        "往空寂里走，先要过一道口。这道口是无影谷口。",
        "光还在身后的时候，这道口已经开在前面。它叫无影谷口。",
    ),
    "乱石滩": (
        "混沌铺开的地方是一片滩，叫做乱石滩。",
        "走进混沌，脚下不再有一条认得出的路。这片地方叫乱石滩。",
        "滩上的路刚才还在，转眼就认不出。这片滩叫乱石滩。",
    ),
}


def nearby_for(name: str) -> list[dict]:
    """奇遇实体之前的近景。三份交代方式不同，每份一两句。"""

    lines = NEARBY[name]
    if len(lines) != 3 or len(set(lines)) < 3:
        raise ValueError(f"{name} 的附近要有三份不同的交代")
    for text in lines:
        count = _clauses(text)
        if count < 1 or count > 2 or text.startswith(("人", "谁")):
            raise ValueError(f"{name} 的附近要是一两句：{text}")
    return [{"mode": mode, "text": text} for mode, text in zip(NEAR_MODES, lines)]


def _content_grams(text: str, skips: tuple[str, ...]) -> set[str]:
    """去掉名字和地名之后，取连续四字，用来查附近是否提前说了后面的特点。"""

    for skip in sorted((item for item in skips if item), key=len, reverse=True):
        text = text.replace(skip, "")
    text = re.sub(r"[，。、；：\s]", "", text)
    if len(text) < 4:
        return set()
    return {text[i:i + 4] for i in range(len(text) - 3)}


def assert_company_distinct(name: str, company: dict, scene: dict, skips: tuple[str, ...]) -> None:
    """同行反应合成一段。六种关系各两三句，彼此不说同一句，也不复述场面。"""

    from encounter_company import RELATIONS

    if tuple(company) != RELATIONS:
        raise ValueError(f"{name} 的同行反应要按关系排好")
    used: set[str] = set()
    for key in RELATIONS:
        text = company.get(key) or ""
        bare = text.replace("〈同行〉", "")
        count = _clauses(text)
        if count < 2 or count > 3 or bare.startswith(("人", "谁")) or len(text) < 36:
            raise ValueError(f"{name} 的同行·{key}要写成两三句：{text}")
        hit = _content_grams(bare, skips) & used
        if hit:
            shown = "、".join(sorted(hit)[:6])
            raise ValueError(f"{name} 的同行·{key}和已有的文字重复：{text}｜{shown}")
        used |= _content_grams(bare, skips)


def assert_scene_distinct(name: str, scene: dict, nearby: list[dict], attributes: list[dict], skips: tuple[str, ...]) -> None:
    """到来、异象、反应挂在这条奇遇上。不和附近、特点、彼此抢同一句话。"""

    body = "".join(item["text"] for item in nearby)
    body += "".join(attr["text"] for attr in attributes)
    body += "".join(line for attr in attributes for line in attr["lines"])
    used = _content_grams(body, skips)
    for key in ("到来", "异象", "反应"):
        text = scene.get(key) or ""
        count = _clauses(text)
        if count < 2 or count > 3 or text.startswith(("人", "谁")):
            raise ValueError(f"{name} 的{key}要写成两三句：{text}")
        hit = _content_grams(text, skips) & used
        if hit:
            shown = "、".join(sorted(hit)[:6])
            raise ValueError(f"{name} 的{key}和已有的文字重复：{text}｜{shown}")
        used |= _content_grams(text, skips)


# 一条奇遇一张状态卡。展开和四档结果对着卡查，状态词允许前后再用。
STATE_CARDS = {
    "赤灵狐": {
        "repeatable": ("松开", "松的", "绷着", "水囊"),
        "body_loose": "松",
        "body_taboo": ("蜷", "缩", "钻"),
        "tail_drop": "垂",
        "trigger": "水囊",
        "place_forbid": "水星",
        "path_words": ("绕开", "贴着烫石", "掌前", "经脉", "丹田", "身外", "周天"),
    },
}
SUCCESS_TIERS = ("通过很多", "通过")
FAILURE_TIERS = ("勉强", "不通过")


def state_repeatable(name: str) -> tuple[str, ...]:
    card = STATE_CARDS.get(name)
    if not card:
        return ()
    return card["repeatable"]


# 姿势词允许前后再用。换一个近义词去躲避四字重复，就会把姿势写成反面。
POSE_TOKENS = (
    "松开", "松的", "松着", "绷着", "绷上", "垂下", "垂着",
    "蜷着", "缩回", "伏着", "藏着", "浮着", "沉下", "抬着", "低下", "摊开",
)
POSE_STEMS = ("蜷", "缩", "钻", "绷", "垂", "松", "伏", "藏", "浮", "沉", "抬", "低", "摊", "弓")


def pose_skips(*texts: str) -> tuple[str, ...]:
    blob = "".join(texts)
    return tuple(token for token in POSE_TOKENS if token in blob)


def continuity_failures(text: str, previous: tuple[str, ...] | list[str]) -> list[str]:
    """「仍 / 重新 / 不再」只能接前两槽里已经写过的姿势。"""

    prev = "".join(previous)
    problems: list[str] = []
    for marker in ("不再", "重新"):
        start = 0
        while True:
            found = text.find(marker, start)
            if found < 0:
                break
            window = text[found + len(marker): found + len(marker) + 3]
            for stem in POSE_STEMS:
                if stem in window and stem not in prev:
                    problems.append(f"「{marker}{stem}」前两槽里还没有「{stem}」：{text}")
                    break
            start = found + len(marker)
    for stem in POSE_STEMS:
        if f"仍{stem}" in text and stem not in prev:
            problems.append(f"「仍{stem}」前两槽里还没有「{stem}」：{text}")
    return problems


def skips_for(row: dict) -> tuple[str, ...]:
    return (
        row.get("name") or "",
        row.get("land") or "",
        *PLACE_SKIPS,
        *state_repeatable(row.get("name") or ""),
    )


def _conditional(text: str) -> bool:
    return "要是" in text or "若" in text or ("一" in text and "就" in text)


def _tail_dropped(text: str) -> bool:
    if "垂" not in text:
        return False
    return "没有" not in text


def state_failures(name: str, attributes: list[dict], scene: dict, result: dict) -> list[str]:
    """对照状态卡列出对不上的句子。没有卡的奇遇不查。"""

    card = STATE_CARDS.get(name)
    if not card:
        return []
    problems: list[str] = []
    by_source = {attr["source"]: attr for attr in attributes}

    def fail(where: str, reason: str, text: str) -> None:
        problems.append(f"{name} 的{where}{reason}：{text}")

    for line in by_source.get("形貌", {}).get("lines") or []:
        if card["body_loose"] not in line:
            fail("形貌", "歇着时身子要是松的", line)
        if any(word in line for word in card["body_taboo"]):
            fail("形貌", "歇着时不能写成蜷、缩、钻", line)
        if _tail_dropped(line):
            fail("形貌", "尾巴要等成功档才垂下", line)
    anomaly = scene.get("异象") or ""
    if anomaly:
        if card["body_loose"] not in anomaly:
            fail("异象", "歇着时身子要是松的", anomaly)
        if any(word in anomaly for word in card["body_taboo"]):
            fail("异象", "歇着时不能写成蜷、缩、钻", anomaly)
        if _tail_dropped(anomaly):
            fail("异象", "尾巴要等成功档才垂下", anomaly)
    for source in ("常性", "异动"):
        for line in by_source.get(source, {}).get("lines") or []:
            if _tail_dropped(line):
                fail(source, "尾巴要等成功档才垂下", line)
            if "重新" in line and "绷" in line:
                fail(source, "「重新绷」要先有一次放下", line)
            if "不再" in line and "摊" in line:
                fail(source, "「不再摊开」要先写过摊开", line)
    for line in by_source.get("忌讳", {}).get("lines") or []:
        if not _conditional(line):
            fail("忌讳", "要写成条件，不能写成已经发生", line)
        if card["trigger"] not in line:
            fail("忌讳", f"触发物只能是{card['trigger']}", line)
        if card["place_forbid"] in line:
            fail("忌讳", "干石上的水星留给地方自己的规矩", line)
        if any(word in line for word in card["body_taboo"]) and "仍" in line:
            fail("忌讳", "「仍」只能接没变过的姿势", line)
        if "重新" in line and "绷" in line:
            fail("忌讳", "「重新绷」要先有一次放下", line)
        if "不再" in line and "摊" in line:
            fail("忌讳", "「不再摊开」要先写过摊开", line)
    introduced = (scene.get("到来") or "") + (scene.get("反应") or "")
    for tier, lines in result.items():
        if not isinstance(lines, dict):
            continue
        action = lines.get("做法") or ""
        landing = lines.get("下落") or ""
        if card["trigger"] in action and card["trigger"] not in introduced:
            fail(tier + "做法", f"{card['trigger']}要先在到来或反应里出现", action)
        for word in card["path_words"]:
            if word in action:
                fail(tier + "做法", "不另写一条功路，去处留在功法档", action)
                break
        if card["place_forbid"] in action:
            fail(tier + "做法", "干石上的水星留给地方自己的规矩", action)
        if tier in SUCCESS_TIERS:
            if card["body_loose"] not in landing:
                fail(tier + "下落", "成功档身子仍是松的", landing)
            if any(word in landing for word in card["body_taboo"]):
                fail(tier + "下落", "成功档不能把身子写成蜷、缩、钻", landing)
            if "仍" in landing and any(word in landing for word in card["body_taboo"]):
                fail(tier + "下落", "「仍」只能接没变过的姿势", landing)
            if not _tail_dropped(landing):
                fail(tier + "下落", "成功档只把绷着的尾巴改成垂下", landing)
        if tier in FAILURE_TIERS and "仍" in landing and any(word in landing for word in card["body_taboo"]):
            fail(tier + "下落", "「仍」只能接没变过的姿势", landing)
    return problems


def assert_state(name: str, attributes: list[dict], scene: dict, result: dict) -> None:
    problems = state_failures(name, attributes, scene, result)
    if problems:
        raise ValueError("\n".join(problems))


def assert_result_distinct(name: str, result: dict, scene: dict, skips: tuple[str, ...]) -> None:
    """四档结果挂在这条奇遇上。不把到来、异象、反应再写一遍。"""

    scene_grams = _content_grams("".join(scene.values()), skips)
    tiers = ("通过很多", "通过", "勉强", "不通过")
    if tuple(result) != tiers:
        raise ValueError(f"{name} 的结果要有四档")
    for tier in tiers:
        lines = result[tier]
        used = set(scene_grams)
        for key in ("做法", "下落", "灵气"):
            text = lines.get(key) or ""
            count = _clauses(text)
            if count < 1 or count > 2 or text.startswith(("人", "谁")):
                raise ValueError(f"{name} 的{tier}{key}要写成一两句：{text}")
            hit = _content_grams(text, skips) & used
            if hit:
                shown = "、".join(sorted(hit)[:6])
                raise ValueError(f"{name} 的{tier}{key}和场面重复：{text}｜{shown}")
            used |= _content_grams(text, skips)


def assert_nearby_distinct(name: str, nearby: list[dict], attributes: list[dict], skips: tuple[str, ...]) -> None:
    """附近只带到这一处并点名。和后面四段共用四字以上的说法，就打回。"""

    body = "".join(attr["text"] for attr in attributes)
    body += "".join(line for attr in attributes for line in attr["lines"])
    later = _content_grams(body, skips)
    for item in nearby:
        hit = _content_grams(item["text"], skips) & later
        if hit:
            shown = "、".join(sorted(hit)[:6])
            raise ValueError(f"{name} 的附近和后面的特点重复：{item['text']}｜{shown}")


def load_prose() -> dict:
    if not PROSE_PATH.exists():
        return {}
    data = json.loads(PROSE_PATH.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("encounter-prose.json 不是对象")
    return data


def overlay_prose(row: dict, book: dict | None = None) -> dict:
    """用生成器写下的句子盖过原文。没有这名的条目就保持原句。"""

    block = (load_prose() if book is None else book).get(row.get("name"))
    if not isinstance(block, dict):
        return row
    nearby = block.get("附近")
    if isinstance(nearby, list) and len(nearby) == 3:
        row["附近"] = [{"mode": mode, "text": text} for mode, text in zip(NEAR_MODES, nearby)]
    written = block.get("attributes")
    if isinstance(written, dict):
        for attr in row.get("attributes") or []:
            lines = written.get(attr["source"])
            if isinstance(lines, list) and len(lines) == 3:
                attr["lines"] = list(lines)
        first = [{"pos": attr["pos"], "text": attr["lines"][0]} for attr in row["attributes"]]
        row["methods"] = [{"name": "其一", "sentences": first}]
        if first:
            row["奇景"] = [first[-1]["text"]]
    scene = block.get("场面")
    if isinstance(scene, dict) and all(scene.get(key) for key in ("到来", "异象", "反应")):
        row["场面"] = {key: scene[key] for key in ("到来", "异象", "反应")}
    result = block.get("结果")
    tiers = ("通过很多", "通过", "勉强", "不通过")
    if isinstance(result, dict) and all(isinstance(result.get(tier), dict) for tier in tiers):
        row["结果"] = {
            tier: {key: result[tier][key] for key in ("做法", "下落", "灵气")}
            for tier in tiers
        }
    from encounter_company import RELATIONS

    company = block.get("同行")
    if isinstance(company, dict) and all(company.get(key) for key in RELATIONS):
        row["同行"] = {key: company[key] for key in RELATIONS}
    return row


def assemble_defined(address: Address) -> dict:
    attributes = []
    for attr in attributes_from(address):
        samples = narrate(address.name, attr["source"])
        attributes.append({
            "pos": attr["pos"],
            "source": attr["source"],
            "text": attr["text"],
            "note": attr["note"],
            "lines": list(samples),
        })
    first = [{"pos": row["pos"], "text": row["lines"][0]} for row in attributes]
    from encounter_company import company_for
    from encounter_scenes import result_for, scene_for

    return {
        "kind": "灵气",
        "name": address.name,
        "land": address.land,
        "spots": list(address.spots),
        "附近": nearby_for(address.name),
        "场面": scene_for(address.name),
        "结果": result_for(address.name),
        "同行": company_for(address.name),
        "attributes": attributes,
        "methods": [{"name": "其一", "sentences": first}],
        "奇景": [first[-1]["text"]],
    }


def check_place(row: dict) -> None:
    for attr in row["attributes"]:
        if len(attr["lines"]) != 3 or len(set(attr["lines"])) < 3:
            raise ValueError(f"{row['name']} 的{attr['source']}要有三份不同的展开")
        for line in attr["lines"]:
            count = _clauses(line)
            if count < 2 or count > 3 or line.startswith(("人", "谁")):
                raise ValueError(f"{row['name']} 的{attr['source']}要写成两三句：{line}")
    skips = skips_for(row)
    assert_nearby_distinct(row["name"], row["附近"], row["attributes"], skips)
    assert_scene_distinct(row["name"], row["场面"], row["附近"], row["attributes"], skips)
    assert_result_distinct(row["name"], row["结果"], row["场面"], skips)
    assert_company_distinct(row["name"], row["同行"], row["场面"], skips)


def generate_defined(address: Address) -> dict:
    row = overlay_prose(assemble_defined(address))
    check_place(row)
    return row


def places_by_spot() -> dict[str, dict]:
    found: dict[str, dict] = {}
    for address in load_addresses():
        row = generate_defined(address)
        for spot in row["spots"]:
            found[spot] = row
    for place in EVENT_PLACES:
        row = generate(place)
        for spot in row["spots"]:
            found[spot] = row
    return found


def wonder_for(spot: str) -> list[str]:
    row = places_by_spot().get(spot)
    if row is None:
        return []
    return list(row["奇景"])


def _check_beings(rows: tuple[dict, ...]) -> None:
    for row in rows:
        if row.get("kind") not in ("物品", "灵兽"):
            raise ValueError(f"{row.get('name')} 的类不对")
        lines = []
        for attr in row["attributes"]:
            if len(attr["lines"]) != 3 or len(set(attr["lines"])) < 3:
                raise ValueError(f"{row['name']} 的{attr['source']}要有三份不同的展开")
            for line in attr["lines"]:
                count = _clauses(line)
                if count < 2 or count > 3 or line.startswith(("人", "谁")) or len(line) < 33:
                    raise ValueError(f"{row['name']} 的展开要写成和灵气同一档的一小段：{line}")
                lines.append(line)
        if len(lines) != 12:
            raise ValueError(f"{row['name']} 应有十二句展开")
        near = row.get("附近") or []
        texts = [item.get("text", "") for item in near]
        if len(texts) != 3 or len(set(texts)) < 3:
            raise ValueError(f"{row['name']} 的附近要有三份不同的交代")
        for text in texts:
            count = _clauses(text)
            if count < 1 or count > 2 or text.startswith(("人", "谁")):
                raise ValueError(f"{row['name']} 的附近要是一两句：{text}")
        skips = skips_for(row)
        assert_nearby_distinct(row["name"], near, row["attributes"], skips)
        scene = row.get("场面") or {}
        assert_scene_distinct(row["name"], scene, near, row["attributes"], skips)
        assert_result_distinct(row["name"], row.get("结果") or {}, scene, skips)
        assert_company_distinct(row["name"], row.get("同行") or {}, scene, skips)
        assert_state(row["name"], row["attributes"], scene, row.get("结果") or {})


def write_lib(path: Path = LIB_PATH) -> None:
    import copy

    from encounter_beings import being_rows

    book = load_prose()
    extra = tuple(overlay_prose(copy.deepcopy(row), book) for row in being_rows())
    _check_beings(extra)
    rows = [generate(place) for place in EVENT_PLACES]
    rows.extend(generate_defined(address) for address in load_addresses())
    rows.extend(extra)
    used = [row["name"] for row in rows if row["name"] in book]
    body = json.dumps(rows, ensure_ascii=False, indent=2)
    text = (
        "// 由 event_place_gen.py 生成。" + PROMPT + "\n"
        "// 奇遇展开句优先用 out/encounter-prose.json。新句按前两槽续写，避免单句另起姿势。\n"
        f"const eventPlaces = {body};\n"
    )
    path.write_text(text, encoding="utf-8")
    if used:
        print("用生成句", "、".join(used))


def main() -> None:
    write_lib()
    for place in EVENT_PLACES:
        row = generate(place)
        print(row["name"], "奇景", len(row["奇景"]))
    from encounter_beings import being_rows

    for address in load_addresses():
        row = generate_defined(address)
        print(row["kind"], row["name"], "属性", len(row["attributes"]))
    for row in being_rows():
        print(row["kind"], row["name"], "属性", len(row["attributes"]))
        for attr in row["attributes"]:
            print(" ", attr["pos"], attr["source"], attr["text"])
            for line in attr["lines"]:
                print("   ", _clauses(line), line)


if __name__ == "__main__":
    main()
