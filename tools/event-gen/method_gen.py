"""功法生成。

炼气五门保留已有正文。筑基、金丹按同一套重写：七项设定、五句正文。
检定四档按用法各写一套：引、取、护、失。性格词对应一种用法，事件页 5b 抽这一套。
四档由生成器按功法设定写成，不手写。

运行本文件会重写 method-lib.js。游戏里的数值表不动。
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LIB_PATH = ROOT / "method-lib.js"
CRED_PATH = Path.home() / ".dsh" / ".credentials.yaml"
API = "https://api.x.ai/v1/chat/completions"

QI = ("流光淬脉", "青岚引息", "坤元守一", "太白敛锋", "玄泉照影")
GRADE_NAMES = ("通过很多", "通过", "勉强", "不通过")
LINE_ROLES = ("心法起手", "周天内景", "外显异象", "功法所长", "行功凶险")
ATTR_KEYS = ("法门立意", "心法口诀", "起手吐纳", "周天内景", "外显异象", "护身手段", "行功反噬")
USES = ("引", "取", "护", "失")
PERSONALITY_USE = {
    "守正": "引",
    "传承": "引",
    "包容": "引",
    "贪婪": "取",
    "侵夺": "取",
    "冷酷": "取",
    "吝啬": "取",
    "热血": "护",
    "厚德": "护",
    "沉溺": "失",
}
USE_HINT = {
    "引": "顺着外面送来的气，送到掌前或身侧承接处，不碰那件东西。成功档去处在掌前、身侧、身外，不要写成归入丹田或走完周天。吐纳要比这门功法平时更稳，不可急催。",
    "取": "催动功法，把外面那口灵气抽进自己经脉。成功档去处在经脉或体内。可以用这门功法平时的快法。",
    "护": "先在身外罩住或挡住威胁，护住那口灵气，再决定收不收。成功档写罩、挡、护在身外，不要先写抽进体内。",
    "失": "功法在体内空转，人没对准外面那件东西。成功档也是内景走完了，只是气没有送到外面。这一套才写丹田、气海、周天。",
}
INWARD_OK = ("归入丹田", "奔行周天", "走完周天", "沉进气海")


def book(attrs: tuple[str, ...], lines: tuple[str, ...], grades: tuple[str, ...]) -> dict:
    if len(attrs) != 7 or len(lines) != 5 or len(grades) != 4:
        raise ValueError("功法要有七项设定、五句正文、四档")
    return {
        "attrs": [[key, text] for key, text in zip(ATTR_KEYS, attrs)],
        "lines": [[role, [text]] for role, text in zip(LINE_ROLES, lines)],
        "grades": dict(zip(GRADE_NAMES, grades)),
    }


FOUNDATION = {
    "离明铸骨": book(
        (
            "火行铸骨。把阳火炼进骨缝，求筋骨先热，真元才沉进骨里",
            "离明入骨，阳火循缝，骨响则成",
            "双掌按在膝上，呼吸短而热，火灵气不在皮肉上停留，直接钻进肋骨的缝里",
            "阳火贴着肋骨一寸一寸往里走，骨缝被烫开一条细缝，热意在脊骨里收成一条赤线，最后沉进气海",
            "骨节轻轻作响，肩背先热，衣料贴着脊梁，近处空气被烘得发干",
            "骨里的阳火可以催到指节，近身先烫后灼，用来挡住贴上来的一下",
            "火比骨缝走得更快时，骨缝会被撑开，肩骨发麻，这口火从缝里泄掉",
        ),
        (
            "《离明铸骨》把阳火往骨缝里送。起手双掌按在膝上，呼吸又短又热，火灵气不在皮肉上停留，直接钻进肋骨的缝里。",
            "阳火贴着肋骨走完一圈，骨缝被烫得微微张开。热意在脊骨里收成一条赤线，沉进气海之后，骨节才轻轻响了一声。",
            "运到肩背时，衣料贴着脊梁发烫，近处的空气被烘得发干。骨节响过之后，这一层热就停在身上，并不往外喷。",
            "骨里的阳火可以催到指节。近身时先烫后灼，挡住的是贴上来的一下，不是远处的一击。",
            "最忌把火催得比骨缝更快。火一旦在缝里撑开，肩骨发麻，这口阳火就从缝里泄掉，气海里什么也留不住。",
        ),
        (
            "你把离明诀按进骨缝，阳火沿着肋骨走完一圈，骨节轻轻一响，热意沉进气海。",
            "阳火入骨，热意停在肩背，吐纳还能跟上，气海里留下一条赤线。",
            "火只烧到半边肋骨，另一边还是凉的，你咬住一口气，才把剩下的热按回骨缝。",
            "阳火在骨缝里炸开，肩骨一麻，这口火从缝里泄出去，气海没有接住。",
        ),
    ),
    "紫府镇岳": book(
        (
            "土行镇岳。把气沉到脚下，在气海里压出一座压得住的根基",
            "紫府沉气，镇岳如山，步定气凝",
            "双足踏实，心神从眉心沉到脚底，借地脉的沉气压实入体的灵气",
            "戊土灵气自脚底上行，像一座小山推过经脉，每过一关便沉一分，在气海压成一座玄黄气台",
            "周身泛起厚重的土黄灵晕，脚下尘石微微下沉，衣袍垂着不动",
            "气台立住之后，可以在身前凝一层厚土灵罡，硬接近处的一击",
            "意念一松，土元就坠死在关窍里，胸口如压巨石，这口气提不起来",
        ),
        (
            "《紫府镇岳》把气从眉心沉到脚底。双足踏实，地脉的沉气被借进来，浮在经脉里的灵气被一层层压实。",
            "戊土灵气自脚底上行，像一座小山推过经脉。每过一关便沉一分，最后在气海压成一座玄黄气台。",
            "气台立住时，周身泛起厚重的土黄灵晕，脚下尘石微微下沉。衣袍垂着，风过也不掀。",
            "这座气台可以往身前推出一层厚土灵罡。近处的一击撞上来，先被这层土意接住，人还站得住。",
            "意念只要一松，土元就坠死在关窍里。胸口如压巨石，双腿发沉，这口气提不起来。",
        ),
        (
            "你把气从眉心沉到脚底，土元像一座小山压进气海，玄黄气台立住，脚下尘石微沉。",
            "土元顺腿上行，气海沉了一沉，气台有了轮廓，人还站得住。",
            "气沉到一半就坠住，膝头发沉，你换了口气，才把剩下的土元托回气海。",
            "土元整座坠在关窍里，双腿像陷进土里，气台没有立住。",
        ),
    ),
    "白虹贯岳": book(
        (
            "金行贯岳。把庚金收成一道白虹，锋从脉里出去，平时仍藏在脉中",
            "白虹藏脉，贯岳方出，鸣则锋成",
            "并指成剑诀，气息短促冷冽，庚金锐气先收进脉里，不急着送到指外",
            "银白金元在经脉里收成一线，贴着脉壁掠过，归入气海时凝成一道还没射出的白虹",
            "指前三寸空气发寒，有一声极轻的金铁清鸣，尘屑被这道寒气吹得斜飞",
            "白虹可以送到指前三寸，用来切开贴身的护罩，锋出去就收",
            "锐气在脉里横着一割，白虹断在腕上，指尖发麻，锋没有送出去",
        ),
        (
            "《白虹贯岳》先把庚金收进脉里。并指成剑诀，气息又短又冷，锐气还不往指外送。",
            "银白金元在经脉里收成一线，贴着脉壁掠过。归入气海时，它凝成一道还没射出的白虹。",
            "白虹将成未成，指前三寸的空气先冷下来，响起一声极轻的金铁清鸣。近处的尘屑被这道寒气吹得斜飞。",
            "这道白虹可以送到指前三寸，切开贴身的一层护罩。锋出去就收，并不留在外面。",
            "锐气若在脉里横着一割，白虹就断在腕上。指尖发麻，锋没有送出去，脉壁先被自己割了一道。",
        ),
        (
            "你并指一引，白虹从脉中贯出，停在指前三寸，空气里一声轻鸣。",
            "金元收成一线，白虹在指前一闪，锋还没送出去，脉里仍连着。",
            "白虹走到腕上就散成几缕，你把剩下的金元重新捏紧，只留住一线寒意。",
            "金元在脉里横着一割，白虹断在腕上，指尖发麻，锋没有落下。",
        ),
    ),
    "玄冥沉渊": book(
        (
            "水行沉渊。把心神沉进一潭冷水，让灵机自己映在潭面上",
            "玄冥止水，沉渊照影，波起则散",
            "闭目，呼吸几不可闻，心神往下一沉，周遭水灵气像细流归进这潭冷水",
            "澄澈水元沿经脉无声流淌，洗过杂念之后，在气海铺成一潭照得见灵机的冷水",
            "周身贴着一层安静的水汽，空气里荡开很浅的涟漪，数丈内的灵机在潭面上现出轮廓",
            "潭面可以用来看近处气机的走向，真元绵软，能把撞上来的力卸开",
            "心神一晃，冷潭翻起来，寒意灌进眉心，这口水元散了，眼前发晕",
        ),
        (
            "《玄冥沉渊》把心神沉进一潭冷水。呼吸几不可闻，周遭的水灵气像细流，自己归进这潭里。",
            "澄澈水元沿经脉无声流淌，把杂念洗到一边。气海里最后铺开一潭冷水，水面照得见近处的灵机。",
            "潭面铺开时，周身贴着一层安静的水汽，空气里荡开很浅的涟漪。数丈之内，灵机在这层水汽上现出轮廓。",
            "这潭冷水用来看近处气机怎么走。撞上来的力先被水意卸开，并不硬接。",
            "心神只要一晃，冷潭就翻起来。寒意灌进眉心，这口水元散掉，眼前跟着发晕。",
        ),
        (
            "你把心神沉进冷潭，水元在气海里铺平，周身水汽安静地贴着，近处灵机映在潭面上。",
            "冷水沿经脉走了一圈，气海清了一清，潭面还是平的。",
            "潭面起了几道纹，寒意倒回腕上，你只留住一缕水元。",
            "心神一晃，冷潭翻起来，寒意灌进眉心，这口水元散了。",
        ),
    ),
    "青帝结庐": book(
        (
            "木行结庐。让青气在气海里搭成一座小庐，生息不断，不求快",
            "青帝结庐，息长不绝，庐成气留",
            "眼观鼻、鼻观心，吐纳又细又长，草木清气渗进毛孔，慢慢送到气海",
            "青气沿经脉像春溪一样铺开，在气海里一根一根搭起一座小庐，庐成之后生息才不断",
            "口鼻间带出草木气，周身灵机慢下来，十步内的叶子和雾都显得清楚",
            "小庐里的青气可以温养暗伤，也能把散掉的一口木元重新养回来",
            "催得太急，青气堵在窍里，小庐立不住，经脉发胀",
        ),
        (
            "《青帝结庐》让青气在气海里搭一座小庐。吐纳又细又长，草木清气渗进毛孔，慢慢才送到气海。",
            "青气沿经脉像春溪一样铺开。到了气海，它一根一根搭起一座小庐，庐有了轮廓，生息才连上。",
            "小庐将成时，口鼻间带出草木气，周身灵机慢了下来。十步之内，叶子和雾都看得清楚。",
            "这座小庐里的青气可以温养暗伤。散掉的一口木元，也能在庐里重新养回来。",
            "最忌催得比呼吸更快。青气堵在窍里，小庐立不住，经脉跟着发胀。",
        ),
        (
            "青气在气海里缓缓搭起一座小庐，口鼻间带出草木气，周身灵机也慢了下来。",
            "青气顺着经脉铺开，气海里的小庐有了轮廓，呼吸还是长的。",
            "青气在中途挤住，小庐只搭了一面，你放慢呼吸，才没让它塌。",
            "青气被催得太急，堵在窍里，小庐没立住，经脉发胀。",
        ),
    ),
}

CORE = {
    "青华化丹": book(
        (
            "木行化丹。把青华收成一粒还没结实的丹影，求它在气海里自己转",
            "青华收丹，影转不散，慢则能成",
            "吐纳比筑基更慢，青华从四肢收向气海，不在经脉里停留",
            "青华在气海里越收越小，最后收成一粒青色丹影，转得很慢，色不散",
            "口鼻间的草木气稳在一处，丹影每转一圈，眉心便亮一下，随即又暗回去",
            "这粒丹影可以分出一缕青华去养伤，丹影本身仍留在气海里转",
            "转得一快，丹影就淡了，青华散回经脉，气海里只剩空转",
        ),
        (
            "《青华化丹》把散在四肢的青华收回气海。吐纳比先前更慢，青华不在经脉里停留，只往气海这一处收。",
            "青华在气海里越收越小。收到最后，它收成一粒青色丹影，转得很慢，色也不散。",
            "丹影每转一圈，口鼻间的草木气就稳一稳，眉心跟着亮一下。亮过就暗回去，并不长留在外面。",
            "这粒丹影可以分出一缕青华去养伤。丹影本身仍留在气海里转，并不跟着那一缕出去。",
            "丹影最怕被催快。一快就淡，青华散回经脉，气海里只剩一下空转。",
        ),
        (
            "青华在气海里收成一粒丹影，色是青的，转得很慢，口鼻间的草木气也稳了。",
            "青华走完一周，丹影在气海里亮了一亮，转势没有乱。",
            "丹影转到一半就淡了，你把剩下的青华重新拢回气海，只保住半粒影子。",
            "青华散开，丹影没能成形，气海里只剩一点空转。",
        ),
    ),
    "九转真焰": book(
        (
            "火行九转。让真焰在丹田里连转，一圈比一圈更纯，不往脉外乱窜",
            "真焰九转，圈亮一度，纯则归丹",
            "阳火诀掐得很轻，真焰先在丹田里点着，不急着跑周天",
            "真焰在丹田里一圈一圈地转，每一圈都把杂火炼掉一点，亮处收在丹田中央",
            "衣摆被热气托起一点，周身的热却不散开，只在丹田这一处一明一暗",
            "转到纯处，可以分出一舌真焰附在指上，用来点开近处的火禁",
            "焰不按圈走，就在脉里乱窜，胸口一热，这口火散了，丹田空下去",
        ),
        (
            "《九转真焰》让真焰在丹田里连转。阳火诀掐得很轻，焰先在丹田里点着，并不跑出去走周天。",
            "真焰在丹田里一圈一圈地转，每一圈都炼掉一点杂火。亮处收在丹田中央，圈数加上去，焰也更纯。",
            "转到第三圈以后，衣摆被热气托起一点。周身的热并不散开，只在丹田这一处一明一暗。",
            "焰转到纯处，可以分出一舌真焰附在指上。它用来点开近处的火禁，点完就收回丹田。",
            "真焰一旦不按圈走，就在脉里乱窜。胸口一热，这口火散掉，丹田随即空下去。",
        ),
        (
            "真焰在丹田里连转数圈，一圈比一圈亮，衣摆被热气托起一点，焰仍收在丹田里。",
            "真焰转完一圈，热意归回丹田，还听你的，并没有往脉外跑。",
            "焰转到第三圈就偏了，你把它按回丹田，只留下半圈的热。",
            "真焰不按圈走，在脉里乱窜，胸口一热，这口火散了。",
        ),
    ),
    "坤鼎承天": book(
        (
            "土行承天。在气海里立一只鼎，求灵气往鼎里落，落进去就沉",
            "坤鼎承天，气落则沉，鼎稳不泄",
            "气先沉到气海，在那里把土元立成鼎壁，鼎口朝上，等灵气自己落进来",
            "灵气往鼎口落，落进去就沉到鼎底，鼎壁每厚一分，气海就更稳一分",
            "脚下不虚，鼎成时周身的土意不再往外散",
            "鼎里沉住的灵气可以慢慢放出来用，一次只倒一勺，鼎本身不倒",
            "鼎沿一裂，灵气就从气海里泻出去，脚下发空，鼎立不住",
        ),
        (
            "《坤鼎承天》在气海里立一只土鼎。气先沉下去，土元被立成鼎壁，鼎口朝上，等灵气自己落进来。",
            "灵气往鼎口落，落进去就沉到鼎底。鼎壁每厚一分，气海就更稳一分，不再跟着呼吸起伏。",
            "鼎立住的时候，脚下不虚。周身的土意收在鼎壁上，不再往外散。",
            "鼎里沉住的灵气可以慢慢倒出来用。一次只倒一勺，鼎本身还立在气海里。",
            "鼎沿只要裂开一道，灵气就从气海里泻出去。脚下发空，这只鼎立不住。",
        ),
        (
            "气海里面立起一只土鼎，灵气往鼎口落，落进去就沉，脚下也不虚。",
            "土鼎有了底，灵气落进一半，另一半还在鼎沿，鼎壁没有漏。",
            "鼎沿裂了一道，灵气漏出一点，你把裂口按住，鼎还没倒。",
            "土鼎立不住，灵气从气海里泻出去，脚下发空。",
        ),
    ),
    "金阙不夜": book(
        (
            "金行不夜。把金元收成一点灯一样的光，停在眉心前，照近不射远",
            "金阙一点，灯在眉前，夜不散光",
            "金元从脉里收到眉心，收成一点，不往外射，先在眉心前停住",
            "这一点在眉心前越收越小，亮却不减，金元仍连着脉，像一盏不夜的灯",
            "光不大，照得近处的尘都静了，再远的地方仍是暗的",
            "这点灯可以照出近处灵物上的一道缝，照见就收回眉心",
            "金元散成碎光，灯没点住，眉心一阵发紧，光回不到脉里",
        ),
        (
            "《金阙不夜》把金元收到眉心前，收成一点灯。这一点不往外射，先停在眉心，脉里仍连着它。",
            "金元在眉心前越收越小，亮却不减。它像一盏不夜的灯，光只照着眼前这一小块。",
            "灯亮起来的时候，近处的尘都静了。再远一点仍是暗的，这点光并不铺开。",
            "这点灯可以照出近处灵物上的一道缝。缝照见了，光就收回眉心，不留在外面。",
            "金元一旦散成碎光，灯就点不住。眉心一阵发紧，这些光回不到脉里。",
        ),
        (
            "金元在眉心前收成一点灯，光不大，照得近处的尘都静了，脉里还连着这点光。",
            "这一点灯亮起来，金元仍收在脉里，没有往外射。",
            "灯火晃了两晃，你把它重新按回眉心，只剩一点光。",
            "金元散成碎光，灯没点住，眉心一阵发紧。",
        ),
    ),
    "玉液还丹": book(
        (
            "水行还丹。让玉液在舌下和气海里各停一汪，清凉从喉口走到丹田",
            "玉液两汪，舌下气海，凉走则还",
            "引水诀很轻，先在舌下聚起一汪，再把同样的一汪送到气海",
            "两汪玉液一上一下，清凉从喉口走到丹田，气海里的那一汪慢慢才满",
            "齿间先凉，丹田后凉，周身的水汽很薄，并不结成雾",
            "舌下那一汪可以咽下去养喉，气海里的那一汪留着，用来把散掉的水元收回来",
            "两汪都散了，清凉变成寒意，从喉口倒回齿间，气海接不住",
        ),
        (
            "《玉液还丹》让玉液在两处停下。舌下先聚起一汪，气海里再停住一汪，清凉才从喉口走到丹田。",
            "两汪玉液一上一下。上面那汪在舌下，下面那汪在气海里慢慢积满，中间这一段凉意是连着的。",
            "齿间先凉，丹田后凉。周身只浮着一层很薄的水汽，并不结成雾。",
            "舌下那一汪可以咽下去养喉。气海里的那一汪留着，把散掉的水元收回来。",
            "两汪只要一起散开，清凉就变成寒意。寒意从喉口倒回齿间，气海什么也没接住。",
        ),
        (
            "玉液在舌下聚起一汪，又在气海里停住一汪，清凉从喉口走到丹田。",
            "舌下那一汪先成，气海里的还在慢慢聚，凉意已经连上。",
            "玉液只停在舌下，气海没接住，你咽了一口，才留下一点。",
            "两汪都散了，清凉变成寒意，从喉口倒回齿间。",
        ),
    ),
}


def _clauses(text: str) -> int:
    return text.count("。")


def _check(name: str, row: dict) -> None:
    for role, pack in row["lines"]:
        text = pack[0]
        count = _clauses(text)
        if count < 2 or count > 3 or text.startswith(("人", "谁", "你")):
            raise ValueError(f"{name} {role} 不合这套：{text}")
    _check_use_grades(name, row["grades"])


def _check_use_grades(name: str, grades: dict) -> None:
    if set(grades) != set(USES):
        raise ValueError(f"{name} 用法不齐：{sorted(grades)}")
    for use in USES:
        block = grades[use]
        if not isinstance(block, dict) or set(block) != set(GRADE_NAMES):
            raise ValueError(f"{name} {use} 档位不齐")
        texts = []
        for grade, text in block.items():
            if not isinstance(text, str) or text.startswith(("人", "谁")) or "。" not in text:
                raise ValueError(f"{name} {use} {grade} 不合这套：{text}")
            if use == "引" and grade in ("通过很多", "通过") and any(token in text for token in INWARD_OK):
                raise ValueError(f"{name} 引 {grade} 去处写成了内修：{text}")
            texts.append(text.strip())
        if len(set(texts)) < 4:
            raise ValueError(f"{name} {use} 四档重复")


def load_key() -> str:
    if not CRED_PATH.exists():
        raise SystemExit("凭据文件不存在：" + str(CRED_PATH))
    for line in CRED_PATH.read_text(encoding="utf-8").splitlines():
        matched = re.match(r"\s*XAI_API_KEY\s*:\s*(\S+)", line)
        if matched:
            return matched.group(1).strip().strip("'\"")
    raise SystemExit("凭据库找不到 XAI_API_KEY")


def post_chat(model: str, text: str, key: str) -> str:
    payload = {
        "model": model,
        "temperature": 0.6,
        "reasoning_effort": "low",
        "messages": [
            {"role": "system", "content": "只输出 JSON 对象。"},
            {"role": "user", "content": text},
        ],
    }
    body = json.dumps(payload).encode()
    req = urllib.request.Request(API, data=body, method="POST")
    req.add_header("Authorization", "Bearer " + key)
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read().decode())
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:400]
        raise SystemExit("HTTP %s: %s" % (exc.code, detail))
    except Exception as exc:  # noqa: BLE001
        raise SystemExit("网络错误 %s: %s" % (type(exc).__name__, exc))
    try:
        return data["choices"][0]["message"]["content"]
    except (KeyError, IndexError):
        raise SystemExit("响应里没有文本")


def parse_grades(raw: str) -> dict:
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end < start:
        raise ValueError("模型没有返回 JSON 对象")
    data = json.loads(text[start : end + 1])
    if not isinstance(data, dict):
        raise ValueError("返回的不是对象")
    return data


def prompt_for(name: str, row: dict) -> str:
    attrs = {key: value for key, value in row["attrs"]}
    lines = {role: pack[0] for role, pack in row["lines"]}
    return (
        "你在为修仙放置游戏写功法检定句。只返回一个 JSON 对象，不要 Markdown。\n"
        "功法名：" + name + "\n"
        "七项设定：" + json.dumps(attrs, ensure_ascii=False) + "\n"
        "五句正文：" + json.dumps(lines, ensure_ascii=False) + "\n"
        "四种用法：" + json.dumps(USE_HINT, ensure_ascii=False) + "\n"
        "四档是：通过很多、通过、勉强、不通过。通过很多是做成了；通过是做成大半；勉强是只做成一点并露出反噬；不通过是反噬发作、气没送到该去的地方。\n"
        "返回形状必须是 {用法: {档名: 一句}}，四种用法、四档都要有。\n"
        "每句必须是一句完整的中文，带句号，主语可以是你。要用这门功法自己的起手、内景、外显、反噬，不要套别的功法的词。\n"
        "同一用法的四档去处必须相同，只改做成了多少。四句不能互相重复。不要写灵兽、水囊、地名、场面里的东西。\n"
        "不要解释，不要额外键。"
    )


def generate_use_grades(name: str, row: dict, model: str, key: str) -> dict:
    last = ""
    for attempt in range(5):
        try:
            raw = post_chat(model, prompt_for(name, row), key)
        except SystemExit as exc:
            last = str(exc)
            print("  重试", name, attempt + 1, last[:120])
            continue
        try:
            grades = parse_grades(raw)
            _check_use_grades(name, grades)
            return {use: {grade: grades[use][grade].strip() for grade in GRADE_NAMES} for use in USES}
        except (ValueError, json.JSONDecodeError, KeyError, TypeError) as exc:
            last = str(exc)
            print("  重试", name, attempt + 1, last[:120])
    raise SystemExit(name + " 四档生成失败：" + last)


def load_lib_books() -> dict:
    if not LIB_PATH.exists():
        return {}
    script = """
const fs = require("fs");
const vm = require("vm");
const src = fs.readFileSync(process.argv[1], "utf8") + "\\nthis.techniqueBooks = techniqueBooks;\\n";
const context = {};
vm.createContext(context);
vm.runInContext(src, context);
process.stdout.write(JSON.stringify(context.techniqueBooks || {}));
"""
    result = subprocess.run(
        ["node", "-e", script, str(LIB_PATH)],
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(result.stdout)


def load_qi() -> dict:
    script = """
const fs = require("fs");
const vm = require("vm");
const src = fs.readFileSync(process.argv[1], "utf8") + "\\nthis.techniqueBooks = techniqueBooks;\\n";
const context = {};
vm.createContext(context);
vm.runInContext(src, context);
const keep = JSON.parse(process.argv[2]);
const out = {};
for (const name of keep) {
  if (!context.techniqueBooks[name]) throw new Error("缺少练气功法 " + name);
  out[name] = context.techniqueBooks[name];
}
process.stdout.write(JSON.stringify(out));
"""
    result = subprocess.run(
        ["node", "-e", script, str(LIB_PATH), json.dumps(list(QI), ensure_ascii=False)],
        check=True,
        capture_output=True,
        text=True,
    )
    kept = json.loads(result.stdout)
    missing = [name for name in QI if name not in kept]
    if missing:
        raise ValueError("练气功法没有留住：" + "、".join(missing))
    return {name: kept[name] for name in QI}


def dump_lib(rows: dict, path: Path = LIB_PATH) -> None:
    books = json.dumps(rows, ensure_ascii=False, indent=2)
    uses = json.dumps(list(USES), ensure_ascii=False)
    mapping = json.dumps(PERSONALITY_USE, ensure_ascii=False, indent=2)
    text = (
        "// 由 method_gen.py 生成。炼气五门保留已有正文。筑基、金丹按同一套重写：七项设定、五句正文。\n"
        "// 四档按用法（引、取、护、失）各写一套。性格词对应一种用法，事件页 5b 抽这一套。\n"
        f"const methodUses = {uses};\n"
        f"const personalityUse = {mapping};\n"
        f"const techniqueBooks = {books};\n"
    )
    path.write_text(text, encoding="utf-8")


def assemble_books() -> dict:
    rows = load_qi()
    rows.update(FOUNDATION)
    rows.update(CORE)
    return rows


def write_lib(path: Path = LIB_PATH, model: str = "grok-4.7", names: tuple[str, ...] | None = None, dry_run: bool = False) -> dict:
    rows = assemble_books()
    existing = load_lib_books()
    targets = list(names) if names else list(rows)
    missing = [name for name in targets if name not in rows]
    if missing:
        raise SystemExit("没有这些功法：" + "、".join(missing))
    if dry_run:
        sample = targets[0]
        print(prompt_for(sample, rows[sample]))
        return rows
    key = load_key()
    for name in rows:
        old = existing.get(name, {}).get("grades")
        if name not in targets:
            if isinstance(old, dict):
                rows[name]["grades"] = old
            continue
        print("生成", name)
        rows[name]["grades"] = generate_use_grades(name, rows[name], model, key)
        if name not in QI:
            _check(name, rows[name])
        else:
            _check_use_grades(name, rows[name]["grades"])
        dump_lib(rows, path)
    dump_lib(rows, path)
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="grok-4.7")
    parser.add_argument("--names", nargs="*", default=None, help="只重写这些功法的四档")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    names = tuple(args.names) if args.names else None
    rows = write_lib(model=args.model, names=names, dry_run=args.dry_run)
    if args.dry_run:
        return
    print("练气", "、".join(QI))
    for name in FOUNDATION:
        print("筑基", name, "用法", "、".join(rows[name]["grades"]))
    for name in CORE:
        print("金丹", name, "用法", "、".join(rows[name]["grades"]))


if __name__ == "__main__":
    main()
