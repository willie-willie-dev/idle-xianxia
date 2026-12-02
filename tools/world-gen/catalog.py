"""灵植、灵兽、神器的先有设定。颜色、形态、性子在进事件之前就写死。"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Kind = Literal["plant", "beast", "artifact"]


@dataclass(frozen=True)
class Setting:
    """一条已经定下来的东西。换一场世界只决定出不出场，不改它的设定。"""

    key: str
    kind: Kind
    name: str
    land_id: str
    color: str
    form: str
    nature: str


PLANTS: tuple[Setting, ...] = (
    Setting(
        "baijing",
        "plant",
        "白茎雪草",
        "wood-grove",
        "茎白，叶缘一点青",
        "贴地丛生，叶缘有细齿",
        "汁能止血，茎一断药性就散。人靠近时叶缘会收紧。",
    ),
    Setting(
        "qingzhen",
        "plant",
        "青针草",
        "wood-grove",
        "针叶青绿",
        "一丛竖在雾里",
        "针尖见血即合，合上之后不再张开。",
    ),
    Setting(
        "chixin",
        "plant",
        "赤心火莲",
        "volcano",
        "瓣赤，芯金",
        "热泉边的单朵",
        "芯里存着火，摘早了芯会灭。",
    ),
    Setting(
        "mogen",
        "plant",
        "墨根止渴藤",
        "spirit-spring",
        "藤墨色",
        "沿井栏垂下来",
        "叶能吸潮，离了水一夜就卷边。",
    ),
    Setting(
        "jinxian",
        "plant",
        "金线草",
        "metal-vein",
        "叶脉是金线",
        "长在石缝里",
        "金线连着石脉，硬拔会连石屑一起断。",
    ),
    Setting(
        "houye",
        "plant",
        "厚叶还魂草",
        "earth-field",
        "叶厚，色土黄",
        "贴着干裂的土",
        "叶汁能把干土重新粘住，根离开土就不再长。",
    ),
    Setting(
        "kongxin",
        "plant",
        "空心兰",
        "void-rift",
        "花近乎透明",
        "一茎直立，没有叶子",
        "花里没有香，折断之后什么也不留。",
    ),
    Setting(
        "hundunzhi",
        "plant",
        "混沌芝",
        "chaos-sea",
        "伞盖紫金相杂",
        "一朵贴在乱石上",
        "同一朵今天补气，明天散气，没有固定的那一面。",
    ),
)

BEASTS: tuple[Setting, ...] = (
    Setting(
        "baihu",
        "beast",
        "白灵狐",
        "wood-grove",
        "毛白，耳尖一点血色",
        "体型幼小，后腿带着旧伤",
        "见人先把伤腿藏到身下，汁味近了才把伤侧过来。",
    ),
    Setting(
        "chihu",
        "beast",
        "赤灵狐",
        "volcano",
        "毛赤，瞳金",
        "瘦，尾尖是焦的",
        "怕水，靠近火才把身子松开。",
    ),
    Setting(
        "molin",
        "beast",
        "墨鳞蛟",
        "spirit-spring",
        "鳞墨色",
        "只有一臂长",
        "离水就喘，人影覆到水面它就沉下去。",
    ),
    Setting(
        "jinbei",
        "beast",
        "金背鼠",
        "metal-vein",
        "背金，腹灰",
        "短尾",
        "守着自己啃过的矿缝，人一伸手就钻进缝里。",
    ),
    Setting(
        "tuming",
        "beast",
        "土鸣",
        "earth-field",
        "皮色如土",
        "圆，几乎没有颈",
        "不动时像一块土，被翻出来才露出眼。",
    ),
    Setting(
        "kongyu",
        "beast",
        "空羽",
        "void-rift",
        "羽近白，没有纹",
        "翼长，落下来没有影子",
        "不叫。人一出声，它就升到听不见的地方。",
    ),
    Setting(
        "hundunshou",
        "beast",
        "混沌兽",
        "chaos-sea",
        "毛色随光变",
        "四肢不对称",
        "上一息靠近，下一息躲开，没有认准的人。",
    ),
    Setting(
        "qinglu",
        "beast",
        "青林鹿",
        "wood-grove",
        "角上挂着青苔",
        "腿长",
        "雾里才现身。人停下脚步，它才把角低下来。",
    ),
)

ARTIFACTS: tuple[Setting, ...] = (
    Setting(
        "yujian",
        "artifact",
        "冷面玉简",
        "metal-vein",
        "玉色青白",
        "薄片，一边有裂纹",
        "按上伤口能把凉气压进去，玉面裂开凉气就散。",
    ),
    Setting(
        "changming",
        "artifact",
        "长明灯",
        "earth-field",
        "铜座，灯芯短",
        "一盏，油壶是另件",
        "吃进灯油才把夜里的灵气收成一缕。油不进芯，这一缕不回头。",
    ),
    Setting(
        "jiping",
        "artifact",
        "汲水瓶",
        "spirit-spring",
        "釉色水青",
        "小口鼓腹",
        "只盛得住刚汲上的那一桶，放下超过一刻，水就回到井里。",
    ),
    Setting(
        "huozhe",
        "artifact",
        "火折",
        "volcano",
        "一头焦黑",
        "一支木折",
        "干燥的那一头才擦得出火，潮了就再也不亮。",
    ),
    Setting(
        "tuyin",
        "artifact",
        "镇土印",
        "earth-field",
        "印面土黄",
        "一方印",
        "盖下去干土会重新合拢，揭起来印文就淡。",
    ),
    Setting(
        "kongling",
        "artifact",
        "空铃",
        "void-rift",
        "铃身透明",
        "没有铃舌",
        "摇起来没有声音，人却会忘了刚才要做的事。",
    ),
    Setting(
        "hundunzhu",
        "artifact",
        "混沌珠",
        "chaos-sea",
        "珠里两色对旋",
        "一颗",
        "握在谁手里就偏向谁刚做过的事，松手就回到对旋。",
    ),
    Setting(
        "qingnang",
        "artifact",
        "青囊",
        "wood-grove",
        "囊面深绿",
        "软囊",
        "只收新鲜的茎叶，隔夜就自己把东西吐出来。",
    ),
)

POOLS: dict[Kind, tuple[Setting, ...]] = {
    "plant": PLANTS,
    "beast": BEASTS,
    "artifact": ARTIFACTS,
}
