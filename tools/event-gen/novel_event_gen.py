"""四层结构化小说奇遇生成器（v2）。

设计目标：
1. 现场状态卡（SceneFrame）：显式约束入场因、在场媒介物（props）、接触姿态（posture）与部位词，
   根除「未见其物先知其病」「凭空变出伤口/水囊」「手悬半空却在加力」等逻辑穿帮。
2. 四幕递进叙事链（起—承—转—合）：
   - 【起】灵地气口 + 寻常入场因 + 初见异相（纯感官画面，禁背设定说明书、禁提前剧透灵气）；
   - 【承】微动作试探 → 奇物即时反应 → 借现象看破习性与灵气来路；
   - 【转】单人走环境临界倒计时与取舍两难；双人走他者具体动作介入（五种关系各具真实动机）；
   - 【合】收束在动手前一息的肢体张力，自然引出抉择。
3. 贴景选项与去机器腔结算：废除万能模板与「，却没有做全」，限制专名复读，强制双人动作闭环。
4. 质量门禁（audit_novel_event）：自动拦截时序倒置、无主道具、7字以上跨段复读（车轱辘话）、专名堆砌与生人叫名。
"""

from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from matrix_gen import NPC, WORDS, apply_substitution

ROOT = Path(__file__).resolve().parent
WORLD_PATH = ROOT.parent / "world-gen" / "out" / "world-seed-1.json"
NPC_PATH = ROOT.parent / "world-gen" / "npcs.json"

Posture = Literal["distant", "holding", "tending"]
MeetingKind = Literal["stranger", "familiar", "friend", "sect", "grudge"]

MEETING_KINDS: tuple[MeetingKind, ...] = (
    "stranger",
    "familiar",
    "friend",
    "sect",
    "grudge",
)
GRUDGE_SLOT = "〈grudge〉"

VOICE = (
    "奇遇以修仙小说的第三者视角感官展开，不贴后台词条，不说车轱辘话。"
    "先见异相，再借试探识破习性与灵气来路，随后危机或旁人动作临头，最后落入抉择。"
    "生人不互通姓名；熟识、朋友、同门、仇敌按各自心思出手。"
)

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
TIERS = ("huge-success", "success", "failure", "huge-failure")
FACTORS = {
    "huge-success": 2,
    "success": 1,
    "failure": 0.5,
    "huge-failure": 0.25,
}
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

# 受控现场媒介词表：凡正文中出现，必须在 SceneFrame.props 或 RivalScene.rival_props 显式声明并提前出场。
MEDIA_LEXICON = (
    "水囊",
    "水袋",
    "水壶",
    "血口",
    "伤口",
    "细口",
    "旧伤",
    "灯油",
    "油壶",
    "药篓",
    "布条",
)

# 仅拦截生成提示词泄漏（不做正常叙事词汇封锁）
META_LEAK_WORDS = (
    "矛盾是",
    "矛盾在",
    "你选择",
    "性格的两面",
)

POSTURE_FORBIDDEN_EARLY: dict[Posture, tuple[str, ...]] = {
    "distant": ("握在你手里", "攥在掌心", "托在掌中", "抓在你手里"),
    "holding": ("隔着几步没碰", "尚未触及", "还没碰到它"),
    "tending": (),
}

NGRAM_LEN = 8
PUNCT_SPLIT_RE = re.compile(r"[，。；：？！、——…「」『』（）\s]+")
CJK_RE = re.compile(r"[\u4e00-\u9fff]+")


class AuditError(ValueError):
    """事件未通过小说叙事与逻辑门禁。"""


@dataclass(frozen=True)
class BeatSpec:
    action: str
    lines: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True)
class RivalScene:
    """双人局的他者冲突模型：按五种关系给出照面与第三幕介入动作。"""

    claim: str
    press: str
    rival_props: tuple[str, ...] = ()
    tails: dict[MeetingKind, str] = field(default_factory=dict)
    turns: dict[MeetingKind, BeatSpec] = field(default_factory=dict)
    poises: dict[MeetingKind, str] = field(default_factory=dict)


@dataclass(frozen=True)
class StanceSpec:
    """单一性格立场的贴景选项与四档结算。"""

    solo_choice: str
    together_choice: str
    solo_results: dict[str, str]
    together_results: dict[str, str]


@dataclass(frozen=True)
class SceneFrame:
    """单条奇遇的四层结构化现场卡。"""

    key: str
    moment: str
    spot: str
    solo_tag: str
    pair_tag: str
    posture: Posture
    props: tuple[str, ...]
    being_parts: tuple[str, ...]
    aliases: tuple[str, ...]
    air: str
    entry: str
    sighting: str
    probe: str
    solo_turn: str
    solo_poise: str
    rival: RivalScene
    earned_cue: str
    missed_cue: str
    stances: dict[str, StanceSpec]
    stable: bool = False


@dataclass(frozen=True)
class StanceBlueprint:
    """单一性格在具体现场下的动作抉择与四档场面演进蓝图。"""

    solo_choice: str
    pair_choice: str
    solo: tuple[str, str, str, str]  # huge-success, success, failure, huge-failure（前段动作与奇物即时反馈）
    pair: tuple[str, str, str, str]  # huge-success, success, failure, huge-failure（含「那人」交手闭环与奇物反馈）


@dataclass(frozen=True)
class CausalMomentSpec:
    """对齐赤灵狐水准的因果叙事规格卡：由生成器组合为完整 SceneFrame 并过五重门禁。"""

    key: str
    moment: str
    spot: str
    solo_tag: str
    pair_tag: str
    posture: Posture
    props: tuple[str, ...]
    rival_props: tuple[str, ...]
    being_parts: tuple[str, ...]
    aliases: tuple[str, ...]
    air: str
    entry: str
    sighting: str
    probe: str
    solo_turn: str
    solo_poise: str
    claim: str
    press: str
    spot_side: str
    focus_ref: str
    stranger_turn: str
    familiar_turn: str
    warn_familiar: str
    friend_turn: str
    friend_line: str
    warn_friend: str
    sect_turn: str
    sect_line: str
    warn_sect: str
    grudge_turn: str
    grudge_line: str
    rival_poise: str  # 含 {who} 占位，自动展开为生人「那人」与熟识「〈npc〉」
    earned_cue: str
    missed_cue: str
    stances: dict[str, StanceBlueprint]
    custom_tails: dict[MeetingKind, str] | None = None
    stable: bool = False


# 30 组地形化照面句式（每段固定汉字切片均 <=6 字，绝不跨事件制造长句复读）
_STRANGER_TAILS: tuple[str, ...] = (
    "{side}还立着一个人，靴尖停在干处，目光落在{ref}上，一直未曾作声。",
    "{side}早先停着一个人，衣摆敛在身侧，视线锁着{ref}，半点声息也无。",
    "{side}还站着一个人，指节搭在袖边，眼神凝在{ref}处，始终没有开口。",
    "{side}斜里立着一个人，脚步收在半途，目光盯住{ref}，静得不发一言。",
    "{side}另有一个人驻足，双手垂在袍侧，只管打量{ref}，并无半分声响。",
    "{side}隔着几步站着一个人，呼吸放得极轻，视线停在{ref}，迟迟未动。",
    "{side}先有一个人停步，靴底踩稳石沿，眼神落在{ref}旁，一直默然无声。",
    "{side}正站着一个人，肩背微绷未动，目光直指{ref}，半句言语也无。",
    "{side}悄然立着一个人，袖口按在腰侧，视线黏在{ref}上，未露半点声气。",
    "{side}偏侧停着一个人，身形隐在风后，眼神锁住{ref}，一直静默不语。",
    "{side}已有一个人先到，足尖点在石外，目光悬在{ref}边，始终不曾出声。",
    "{side}还留着一个人，手掌虚按佩囊，视线落在{ref}处，半晌未发一语。",
)

_FAMILIAR_TAILS: tuple[str, ...] = (
    "{side}立着" + NPC + "。你认出对方，对方略一点头，视线却未离{ref}。",
    "{side}停着" + NPC + "。四目偶一相接，对方颔首示意，目光仍锁着{ref}。",
    "{side}站着" + NPC + "。彼此照面认出，对方只微抬下颌，眼神依旧落在{ref}。",
    "{side}正是" + NPC + "。对方瞥见是你，轻点下巴算作招呼，随即便盯回{ref}。",
    "{side}先到了" + NPC + "。你二人打了个照面，对方默然颔首，视线仍黏在{ref}。",
    "{side}恰有" + NPC + "驻足。认出你后，对方只略敛衣袖，目光并未移开{ref}。",
    "{side}立着旧识" + NPC + "。对方朝你微一欠身，未曾寒暄，眼神便落回{ref}。",
    "{side}停着熟面孔" + NPC + "。彼此心照点头，谁也没出声，目光俱在{ref}。",
    "{side}站着曾见过的" + NPC + "。对方看清你面容，略一颔首，视线重归{ref}。",
    "{side}已有" + NPC + "在侧。照面认出彼此，对方轻抬眉梢，随即又盯住{ref}。",
    "{side}偏巧是" + NPC + "。对方朝你点了点头，半步未挪，眼神仍停在{ref}。",
    "{side}立着相识的" + NPC + "。双方只以目示意，未发一言，视线齐聚{ref}。",
)

_FRIEND_TAILS: tuple[str, ...] = (
    NPC + "先一步停在{side}。瞥见是你，对方紧绷的肩头微松，朝{ref}努了努嘴，未敢高声。",
    NPC + "也到了{side}。看清来人是你，对方眉间一展，抬指虚点{ref}，屏息未语。",
    "{side}站着" + NPC + "。认出老友，对方按在袖口的手松开半分，只以眼神示意{ref}。",
    NPC + "正立在{side}。见你走近，对方露出几分喜色，忙竖指唇边，目光引向{ref}。",
    "{side}恰是好友" + NPC + "。照面看清是你，对方悄然松了口气，朝{ref}轻偏下颌。",
    NPC + "早停在{side}。瞧见你过来，对方紧抿的嘴角微弯，压住脚步指向{ref}。",
    "{side}立着" + NPC + "。发现是你同行，对方肩线一缓，递来一道眼色落向{ref}。",
    NPC + "先候在{side}。一见你的身影，对方戒备尽收，只轻轻朝{ref}扬了扬眉。",
    "{side}正是" + NPC + "。见熟友至此，对方掌心微放，悄无声息用目光点向{ref}。",
    NPC + "也驻足{side}。瞥清你的面目，对方神色一宽，敛声屏气同你望向{ref}。",
    "{side}停着" + NPC + "。瞧见是你到了，对方收起护身手势，默默朝{ref}偏了偏头。",
    NPC + "恰在{side}歇步。见你近前，对方眼底透出笑意，只拿视线轻轻托向{ref}。",
)

_SECT_TAILS: tuple[str, ...] = (
    NPC + "也停在{side}。同门照面，彼此只按袖默然一揖，目光便一齐落回{ref}。",
    "{side}立着同门" + NPC + "。双方认出衣饰，无声抱拳见礼，视线随即共聚{ref}。",
    NPC + "先一步立在{side}。同门相逢，各自敛袖微躬，谁也未出声惊扰{ref}。",
    "{side}正是门中" + NPC + "。照面互施半礼，彼此心领神会，眼神双双停向{ref}。",
    NPC + "亦在{side}驻足。见是同门师友，对方按诀轻揖，目光旋即转回{ref}。",
    "{side}站着同门" + NPC + "。你二人默然颔首行礼，衣袂不动，视线齐锁{ref}。",
    NPC + "早立于{side}。认出同门路数，对方垂袖一礼，随即便静静盯回{ref}。",
    "{side}恰有同门" + NPC + "。彼此只以门中手势轻叩，屏住声息共看{ref}。",
    NPC + "正停在{side}。同门打个照面，略一拱手为礼，目光便重又凝在{ref}。",
    "{side}先到了同门" + NPC + "。双方无声见礼罢，脚步各守原处，视线齐落{ref}。",
    NPC + "也候在{side}。瞥见同门衣襟，对方微揖示意，眼神一刻未离{ref}。",
    "{side}立着门内" + NPC + "。照面轻按剑袖，彼此不发一言，目光同指{ref}。",
)

_GRUDGE_TAILS: tuple[str, ...] = (
    "{side}偏偏立着" + NPC + "。" + GRUDGE_SLOT + "四目冷冷一撞，对方嘴角微扯，视线死死钉回{ref}。",
    "{side}竟站着" + NPC + "。" + GRUDGE_SLOT + "狭路照面，对方眼底寒芒一闪，目光旋即锁住{ref}。",
    "冤家路窄，{side}停着" + NPC + "。" + GRUDGE_SLOT + "对方冷眼扫过你，指节暗扣，视线落回{ref}。",
    "{side}偏巧是" + NPC + "。" + GRUDGE_SLOT + "目光相触的刹那，对方神色骤冷，转眼盯死{ref}。",
    "{side}赫然立着" + NPC + "。" + GRUDGE_SLOT + "对方鼻间几不可闻地冷哼，眼神寸步不让地钉在{ref}。",
    "{side}早站着宿敌" + NPC + "。" + GRUDGE_SLOT + "彼此冷眸一碰，对方按袖冷立，目光直取{ref}。",
    "{side}竟是" + NPC + "当面。" + GRUDGE_SLOT + "对方唇角勾起一丝讥色，随即便把视线压回{ref}。",
    "{side}恰恰停着" + NPC + "。" + GRUDGE_SLOT + "隔空对视一眼，对方眸色沉寒，牢牢盯住{ref}。",
    "{side}立着有过节的" + NPC + "。" + GRUDGE_SLOT + "对方瞥见是你，眼神一凛，视线重又咬住{ref}。",
    "{side}偏遇上" + NPC + "。" + GRUDGE_SLOT + "四目交锋半息，对方面沉如水，目光斜斜锁向{ref}。",
    "{side}站着结怨的" + NPC + "。" + GRUDGE_SLOT + "对方冷冷打量你一眼，半步不退，眼神落定{ref}。",
    "{side}正是旧怨" + NPC + "。" + GRUDGE_SLOT + "照面寒意顿生，对方敛去笑意，视线紧扣{ref}。",
)


def _format_choice(word: str, text: str) -> str:
    body = text.strip()
    if body.startswith(f"{word}。"):
        body = body[len(word) + 1 :].strip()
    if not body.endswith("。"):
        body += "。"
    return f"{word}。{body}"


def _join_cue(scene_text: str, cue: str) -> str:
    clean_scene = scene_text.strip()
    clean_cue = cue.strip().rstrip("。")
    if clean_cue in clean_scene:
        return clean_scene if clean_scene.endswith("。") else f"{clean_scene}。"
    if clean_scene.endswith(("，", "；", "——")):
        return f"{clean_scene}{clean_cue}。"
    if clean_scene.endswith("。"):
        return f"{clean_scene[:-1]}；{clean_cue}。"
    return f"{clean_scene}，{clean_cue}。"


def compose_scene_frame(spec: CausalMomentSpec, index: int = 0) -> SceneFrame:
    """将结构化因果规格卡（CausalMomentSpec）组合为完整四幕 SceneFrame。"""
    if spec.custom_tails is not None:
        tails = dict(spec.custom_tails)
    else:
        slot = index % len(_STRANGER_TAILS)
        # 在「一个人」分支中避免把含「人」字的短语黏成奇怪复词，直接填入地形与焦点
        tails = {
            "stranger": _STRANGER_TAILS[slot].format(side=spec.spot_side, ref=spec.focus_ref),
            "familiar": _FAMILIAR_TAILS[(slot + 2) % len(_FAMILIAR_TAILS)].format(side=spec.spot_side, ref=spec.focus_ref),
            "friend": _FRIEND_TAILS[(slot + 5) % len(_FRIEND_TAILS)].format(side=spec.spot_side, ref=spec.focus_ref),
            "sect": _SECT_TAILS[(slot + 7) % len(_SECT_TAILS)].format(side=spec.spot_side, ref=spec.focus_ref),
            "grudge": _GRUDGE_TAILS[(slot + 9) % len(_GRUDGE_TAILS)].format(side=spec.spot_side, ref=spec.focus_ref),
        }

    turns: dict[MeetingKind, BeatSpec] = {
        "stranger": BeatSpec(action=spec.stranger_turn, lines=()),
        "familiar": BeatSpec(action=spec.familiar_turn, lines=(("你", spec.warn_familiar),)),
        "friend": BeatSpec(
            action=spec.friend_turn,
            lines=((NPC, spec.friend_line), ("你", spec.warn_friend)),
        ),
        "sect": BeatSpec(
            action=spec.sect_turn,
            lines=((NPC, spec.sect_line), ("你", spec.warn_sect)),
        ),
        "grudge": BeatSpec(
            action=spec.grudge_turn,
            lines=((NPC, spec.grudge_line),),
        ),
    }

    poises: dict[MeetingKind, str] = {
        kind: spec.rival_poise.format(who=("那人" if kind == "stranger" else NPC))
        for kind in MEETING_KINDS
    }

    stances: dict[str, StanceSpec] = {}
    for _, _, word in WORDS:
        bp = spec.stances[word]
        serves = word in SERVES
        solo_res: dict[str, str] = {}
        pair_res: dict[str, str] = {}
        for t_idx, tier in enumerate(TIERS):
            cue = spec.earned_cue if (serves and FACTORS[tier] >= 1) else spec.missed_cue
            solo_res[tier] = _join_cue(bp.solo[t_idx], cue)
            pair_res[tier] = _join_cue(bp.pair[t_idx], cue)
        stances[word] = StanceSpec(
            solo_choice=_format_choice(word, bp.solo_choice),
            together_choice=_format_choice(word, bp.pair_choice),
            solo_results=solo_res,
            together_results=pair_res,
        )

    return SceneFrame(
        key=spec.key,
        moment=spec.moment,
        spot=spec.spot,
        solo_tag=spec.solo_tag,
        pair_tag=spec.pair_tag,
        posture=spec.posture,
        props=spec.props,
        being_parts=spec.being_parts,
        aliases=spec.aliases,
        air=spec.air,
        entry=spec.entry,
        sighting=spec.sighting,
        probe=spec.probe.rstrip("。") + "。",
        solo_turn=spec.solo_turn.rstrip("。") + "。",
        solo_poise=spec.solo_poise.rstrip("。") + "。",
        rival=RivalScene(
            claim=spec.claim,
            press=spec.press,
            rival_props=spec.rival_props,
            tails=tails,
            turns=turns,
            poises=poises,
        ),
        earned_cue=spec.earned_cue.rstrip("。"),
        missed_cue=spec.missed_cue.rstrip("。"),
        stances=stances,
        stable=spec.stable,
    )


def load_world() -> dict[str, dict]:
    """读取冻结世界并与世界目录核对。"""
    world_gen = ROOT.parent / "world-gen"
    if str(world_gen) not in sys.path:
        sys.path.insert(0, str(world_gen))
    from catalog import ARTIFACTS, BEASTS, PLANTS
    from lands import LAND_BY_ID

    payload = json.loads(WORLD_PATH.read_text(encoding="utf-8"))
    frozen = {
        row["key"]: row
        for row in [*payload["plants"], *payload["beasts"], *payload["artifacts"]]
    }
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
            for field_name in ("name", "color", "form", "nature"):
                if row[field_name] != src[field_name]:
                    raise AuditError(f"{setting.key} 的 {field_name} 与冻结世界不一致")
            if row["landName"] != src["landName"]:
                raise AuditError(f"{setting.key} 的灵地与冻结世界不一致")
        beings[setting.key] = row
    missing = [key for key in frozen if key not in beings]
    if missing:
        raise AuditError(f"冻结世界含未知条目：{missing}")
    return beings


def load_npc_names() -> tuple[str, ...]:
    rows = json.loads(NPC_PATH.read_text(encoding="utf-8"))
    return tuple(row["name"] for row in rows)


def base_gain_for(realm: str, stage: str) -> int:
    return max(1, round(THRESHOLDS[(realm, stage)] / 10))


def gain_for_word(base: int, word: str) -> float:
    if word in SERVES:
        return base
    return max(1, round(base * 0.25))


def _beat_dict(spec: BeatSpec) -> dict:
    return {
        "action": spec.action,
        "lines": [{"speaker": speaker, "text": text} for speaker, text in spec.lines],
    }


def build_lead(frame: SceneFrame) -> str:
    return f"{frame.air}{frame.entry}{frame.sighting}"


def _event_id(realm: str, stage: str, together: bool, frame: SceneFrame) -> str:
    company = "together" if together else "solo"
    slug = frame.key if frame.stable else f"{frame.key}-{frame.moment}"
    return f"world-{REALM_KEY[realm]}-{STAGE_KEY[stage]}-{company}-{slug}"


def render_novel_event(
    being: dict,
    frame: SceneFrame,
    realm: str,
    stage: str,
    together: bool,
) -> dict:
    """按四层框架将 SceneFrame 渲染为标准 GameEvent 结构，并执行门禁校验。"""
    name = being["name"]
    base = base_gain_for(realm, stage)
    lead = build_lead(frame)
    background = lead + (frame.rival.tails["stranger"] if together else "")
    title = f"{frame.spot}的{name}·{frame.pair_tag if together else frame.solo_tag}"

    if together:
        meetings: dict[str, dict] = {}
        for kind in MEETING_KINDS:
            beats = [
                _beat_dict(BeatSpec(frame.probe)),
                _beat_dict(frame.rival.turns[kind]),
                _beat_dict(BeatSpec(frame.rival.poises[kind])),
            ]
            meetings[kind] = {
                "tail": frame.rival.tails[kind],
                "performance": beats,
            }
        default_performance = meetings["stranger"]["performance"]
    else:
        meetings = {}
        default_performance = [
            _beat_dict(BeatSpec(frame.probe)),
            _beat_dict(BeatSpec(frame.solo_turn)),
            _beat_dict(BeatSpec(frame.solo_poise)),
        ]

    responses = []
    options = []
    for element, side, word in WORDS:
        stance = frame.stances[word]
        choice = stance.together_choice if together else stance.solo_choice
        raw_results = stance.together_results if together else stance.solo_results
        gain = gain_for_word(base, word)
        results = {
            tier: {
                "text": raw_results[tier],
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
                "text": choice,
                "results": results,
            }
        )
        options.append(
            {
                "text": choice,
                "outcome": raw_results["success"],
                "cultivationGain": gain,
                "staminaCost": 10,
            }
        )

    event: dict = {
        "id": _event_id(realm, stage, together, frame),
        "kind": "story",
        "realm": realm,
        "stage": stage,
        "title": title,
        "location": being["landName"],
        "weeks": WEEKS[stage],
        "baseGain": base,
        "text": background,
        "background": background,
        "performance": default_performance,
        "responses": responses,
        "options": options,
        "together": together,
    }
    if together:
        event["lead"] = lead
        event["meetings"] = meetings
        event["npc"] = {
            "slot": NPC,
            "claim": frame.rival.claim,
            "press": frame.rival.press,
        }

    audit_novel_event(event, being, frame, together, base)
    return apply_substitution(event)


def _clean_for_ngrams(text: str) -> list[str]:
    stripped = text.replace(NPC, " ").replace(GRUDGE_SLOT, " ")
    chunks: list[str] = []
    for part in PUNCT_SPLIT_RE.split(stripped):
        for cjk in CJK_RE.findall(part):
            if len(cjk) >= NGRAM_LEN:
                chunks.append(cjk)
    return chunks


def _find_repeated_ngram(paragraphs: list[str]) -> tuple[str, int, int] | None:
    """检查同一阅读路径的各段之间是否存在 >=7 字的重复短语（反车轱辘话）。

    同一段落内部或跨段落皆不允许复读同一长短语。
    """
    seen: dict[str, tuple[int, int]] = {}
    for p_idx, para in enumerate(paragraphs):
        for chunk in _clean_for_ngrams(para):
            for i in range(len(chunk) - NGRAM_LEN + 1):
                gram = chunk[i : i + NGRAM_LEN]
                prev = seen.get(gram)
                if prev is not None:
                    prev_p, prev_pos = prev
                    # 同一 chunk 内相邻滑动窗口不构成重复，需跨位置且非重叠
                    if prev_p != p_idx or abs(i - prev_pos) >= NGRAM_LEN:
                        return gram, prev_p, p_idx
                else:
                    seen[gram] = (p_idx, i)
    return None


def _mentions_being(text: str, name: str, aliases: tuple[str, ...]) -> bool:
    if name in text:
        return True
    return any(alias in text for alias in aliases)


def audit_novel_event(
    event: dict,
    being: dict,
    frame: SceneFrame,
    together: bool,
    base: int,
) -> None:
    """四层结构化门禁校验。任何违背小说感观或因果一致性的文本直接抛错。"""
    event_id = event["id"]
    name = being["name"]
    lead = build_lead(frame)
    facing_blob = json.dumps(
        {
            key: event[key]
            for key in (
                "title",
                "text",
                "background",
                "lead",
                "performance",
                "meetings",
                "responses",
                "options",
            )
            if key in event
        },
        ensure_ascii=False,
    )

    # 0. 提示词泄漏与写死 NPC 名字检查（不做正常叙事词汇封锁）
    for phrase in META_LEAK_WORDS:
        if phrase in facing_blob:
            raise AuditError(f"{event_id} 出现了生成提示词痕迹：「{phrase}」")
    for npc_name in load_npc_names():
        if npc_name in facing_blob:
            raise AuditError(f"{event_id} 正文写死了目录人名「{npc_name}」")

    # 1. 第一层：现场状态卡（时序、开篇感官、姿态、在场媒介前后一致）
    if frame.posture not in POSTURE_FORBIDDEN_EARLY:
        raise AuditError(f"{event_id} 非法接触姿态：{frame.posture}")
    if frame.posture == "tending" and not frame.props:
        raise AuditError(f"{event_id} 为持物施为姿态（tending），但 props 为空")

    if being["landName"] not in lead or frame.spot not in lead:
        raise AuditError(f"{event_id} 第一幕【起】未自然交代灵地「{being['landName']}」或地点「{frame.spot}」")
    if name not in lead:
        raise AuditError(f"{event_id} 第一幕【起】未引出奇物「{name}」")

    first_sight = lead.index(name)
    before_sight = lead[:first_sight]
    for part in frame.being_parts:
        if part in before_sight:
            raise AuditError(
                f"{event_id} 时序倒置：尚未看见「{name}」，入场句已提前提及部位「{part}」"
            )
    if name in frame.entry:
        raise AuditError(f"{event_id} 时序倒置：入场因 entry 中提前出现了「{name}」")

    if being["nature"] in lead:
        raise AuditError(f"{event_id} 第一幕直接粘贴了后台习性词条「{being['nature']}」")
    if "灵气" in lead:
        raise AuditError(f"{event_id} 第一幕尚未试探就提前剧透了「灵气」机制")

    for forbidden in POSTURE_FORBIDDEN_EARLY[frame.posture]:
        if forbidden in lead or forbidden in frame.probe:
            raise AuditError(f"{event_id} 姿态为 {frame.posture}，却出现冲突描写「{forbidden}」")

    allowed_props = set(frame.props) | (set(frame.rival.rival_props) if together else set())
    for medium in MEDIA_LEXICON:
        if medium in facing_blob and medium not in allowed_props:
            raise AuditError(
                f"{event_id} 出现了未在 SceneFrame 声明的无主媒介词「{medium}」"
            )
    for prop in frame.props:
        if prop not in lead:
            raise AuditError(f"{event_id} 声明的主角/现场媒介「{prop}」未在第一幕【起】铺垫")

    # 2. 第二层：四幕结构、事件格式与分支协议校验
    openings: list[tuple[str, str, list[dict]]] = []
    if together:
        meetings = event.get("meetings") or {}
        if tuple(meetings) != MEETING_KINDS:
            raise AuditError(f"{event_id} 双人五种关系分支不齐")
        if event["background"] != lead + meetings["stranger"]["tail"]:
            raise AuditError(f"{event_id} 双人缺省背景未对齐生人分支")
        for kind in MEETING_KINDS:
            m_tail = meetings[kind]["tail"]
            m_beats = meetings[kind]["performance"]
            openings.append((kind, lead + m_tail, m_beats))
    else:
        if NPC in facing_blob or GRUDGE_SLOT in facing_blob or "「" in facing_blob or "你说" in facing_blob or "那人" in facing_blob:
            raise AuditError(f"{event_id} 单人事件混入了双人符号、引号或「那人」")
        openings.append(("solo", event["background"], event["performance"]))

    for branch_name, opening_text, beats in openings:
        if not (100 <= len(opening_text) <= 280):
            raise AuditError(
                f"{event_id} [{branch_name}] 第一幕长度 {len(opening_text)} 字，应在 100–280 字"
            )
        if "你" not in opening_text:
            raise AuditError(f"{event_id} [{branch_name}] 第一幕缺少主角视角「你」")
        if opening_text.count(name) != 1:
            raise AuditError(
                f"{event_id} [{branch_name}] 第一幕奇物全名「{name}」出现 {opening_text.count(name)} 次，应只出现 1 次"
            )
        if len(beats) != 3:
            raise AuditError(f"{event_id} [{branch_name}] 演进应为【承、转、合】三幕，实际 {len(beats)} 幕")

        act2 = beats[0]["action"]
        if beats[0]["lines"]:
            raise AuditError(f"{event_id} [{branch_name}] 第二幕【承】应专注观察试探，不插对白卡")
        if "你" not in act2 or "灵气" not in act2:
            raise AuditError(f"{event_id} [{branch_name}] 第二幕【承】未交代试探与灵气来路")
        if len(act2) < 60:
            raise AuditError(f"{event_id} [{branch_name}] 第二幕【承】内容过短（{len(act2)}字）")

        act3_beat = beats[1]
        act3 = act3_beat["action"]
        if len(act3) < 45:
            raise AuditError(f"{event_id} [{branch_name}] 第三幕【转】冲突铺陈过短（{len(act3)}字）")
        if not together and "你" not in act3:
            raise AuditError(f"{event_id} [solo] 单人第三幕【转】需包含主角「你」")

        story_lines = [line["text"] for beat in beats for line in beat["lines"]]
        story_dup = _find_repeated_ngram([opening_text, *(beat["action"] for beat in beats), *story_lines])
        if story_dup is not None:
            gram, p1, p2 = story_dup
            raise AuditError(
                f"{event_id} [{branch_name}] 检出车轱辘话重复短语「{gram}」（第 {p1 + 1} 段与第 {p2 + 1} 段）"
            )

        act4_beat = beats[2]
        act4 = act4_beat["action"]
        if act4_beat["lines"]:
            raise AuditError(f"{event_id} [{branch_name}] 第四幕【合】应停在抉择瞬间，不插对白卡")
        if "你" not in act4 or not _mentions_being(act4, name, frame.aliases):
            raise AuditError(f"{event_id} [{branch_name}] 第四幕【合】缺少主角与奇物的临场张力")

        for idx, beat in enumerate(beats, start=2):
            if beat["action"].count(name) > 2:
                raise AuditError(
                    f"{event_id} [{branch_name}] 第 {idx} 幕全名「{name}」堆砌过多（{beat['action'].count(name)} 次）"
                )
            if not together and beat["lines"]:
                raise AuditError(f"{event_id} 单人事件第 {idx} 幕不应有语音卡")
            for line in beat["lines"]:
                if line["speaker"] not in ("你", NPC):
                    raise AuditError(f"{event_id} 非法说话人：{line['speaker']}")

        if together:
            if branch_name == "stranger":
                branch_blob = json.dumps({"o": opening_text, "b": beats}, ensure_ascii=False)
                if NPC in branch_blob or GRUDGE_SLOT in branch_blob:
                    raise AuditError(f"{event_id} 生人分支不应出现名字或旧账占位")
                if act3_beat["lines"]:
                    raise AuditError(f"{event_id} 生人分支不互通姓名，不应弹语音对白卡")
                if "那人" not in act3 or "一个人" not in opening_text:
                    raise AuditError(f"{event_id} 生人分支需以「一个人 / 那人」呈现对方动作")
            else:
                if NPC not in meetings[branch_name]["tail"] or NPC not in act3 or NPC not in act4:
                    raise AuditError(f"{event_id} [{branch_name}] 熟识关系需在起、转、合三处贯穿 {NPC}")
                if len(act3_beat["lines"]) > 2:
                    raise AuditError(f"{event_id} [{branch_name}] 第三幕对白超过 2 句")
                if branch_name == "friend" and len(act3_beat["lines"]) == 0:
                    raise AuditError(f"{event_id} [friend] 朋友分支需有对白互动")
                if branch_name == "grudge":
                    if GRUDGE_SLOT not in meetings["grudge"]["tail"]:
                        raise AuditError(f"{event_id} 仇敌分支缺少旧账占位 {GRUDGE_SLOT}")
                elif GRUDGE_SLOT in json.dumps({"o": opening_text, "b": beats}, ensure_ascii=False):
                    raise AuditError(f"{event_id} [{branch_name}] 非仇敌分支混入了旧账占位")

            for r_prop in frame.rival.rival_props:
                if r_prop not in opening_text and r_prop not in act3:
                    raise AuditError(
                        f"{event_id} [{branch_name}] 他者媒介「{r_prop}」未在第一幕或第三幕登场"
                    )

    if together:
        norm_turns = {
            meetings[k]["performance"][1]["action"].replace(NPC, "那人")
            for k in MEETING_KINDS
        }
        if len(norm_turns) < 4:
            raise AuditError(f"{event_id} 双人关系分支的第三幕动作未按关系动机展开差异")

    # 3. 第三层：选项格式、双人闭环、灵气去向与数值倍率校验
    if len(event["options"]) != 5 or len(event["responses"]) != 5:
        raise AuditError(f"{event_id} 应有五种性格应对")

    for option, response in zip(event["options"], event["responses"], strict=True):
        word = response["word"]
        choice_text = option["text"]
        if not choice_text.startswith(f"{word}。") or name not in choice_text:
            raise AuditError(f"{event_id} [{word}] 选项格式需以「{word}。」开头并点明「{name}」")
        if len(choice_text) < 16:
            raise AuditError(f"{event_id} [{word}] 选项过于简略：「{choice_text}」")
        if NPC in choice_text:
            raise AuditError(f"{event_id} [{word}] 共享选项不可含 {NPC}，以免生人局剧透姓名")

        expected_gain = gain_for_word(base, word)
        if option["cultivationGain"] != expected_gain:
            raise AuditError(f"{event_id} [{word}] 基础修为不匹配")

        for tier in TIERS:
            res = response["results"][tier]
            out_text = res["text"]
            if out_text.count(name) != 1:
                raise AuditError(
                    f"{event_id} [{word}·{tier}] 结算中全名「{name}」出现 {out_text.count(name)} 次，应严格为 1 次（其余用代词）"
                )
            if "灵气" not in out_text:
                raise AuditError(f"{event_id} [{word}·{tier}] 结算未交代灵气去向")

            earned = word in SERVES and FACTORS[tier] >= 1
            if earned:
                if frame.earned_cue not in out_text or "只剩一点" in out_text:
                    raise AuditError(f"{event_id} [{word}·{tier}] 做成结算未匹配 earned_cue 或混入只剩一点")
            else:
                if frame.missed_cue not in out_text or frame.earned_cue in out_text or "只剩一点" not in out_text:
                    raise AuditError(f"{event_id} [{word}·{tier}] 未做成结算未匹配 missed_cue")

            if together:
                if "那人" not in out_text:
                    raise AuditError(f"{event_id} [{word}·{tier}] 双人结算未回应「那人」的后续动作（缺少闭环）")
                if NPC in out_text:
                    raise AuditError(f"{event_id} [{word}·{tier}] 共享结算不应含 {NPC}")

            if len(out_text) < 45:
                raise AuditError(f"{event_id} [{word}·{tier}] 结算描写过于简略（{len(out_text)}字）")

            if res["cultivationGain"] != expected_gain * FACTORS[tier]:
                raise AuditError(f"{event_id} [{word}·{tier}] 修为倍率计算错误")

            for branch_name, opening_text, beats in openings:
                spoken_lines = [
                    line["text"]
                    for beat in beats
                    for line in beat["lines"]
                ]
                reading_path = [
                    opening_text,
                    *(beat["action"] for beat in beats),
                    *spoken_lines,
                    out_text,
                ]
                dup = _find_repeated_ngram(reading_path)
                if dup is not None:
                    gram, p1, p2 = dup
                    raise AuditError(
                        f"{event_id} [{branch_name}/{word}·{tier}] 检出车轱辘话重复短语「{gram}」（第 {p1 + 1} 段与第 {p2 + 1} 段）"
                    )


def audit_novel_pool(events: list[dict], frames: list[SceneFrame] | None = None) -> None:
    """跨全池 120 条事件的结构分布与唯一性校验（不做特定用词封锁）。"""
    if len(events) != 120:
        raise AuditError(f"事件池总数应为 120，实际 {len(events)}")

    ids = [e["id"] for e in events]
    if len(set(ids)) != 120:
        raise AuditError("事件池存在重复 id")

    backgrounds = [e["background"] for e in events]
    if len(set(backgrounds)) != 120:
        raise AuditError("事件池存在重复开篇背景")

    solos = [e for e in events if not e.get("together")]
    pairs = [e for e in events if e.get("together")]
    if len(solos) != 60 or len(pairs) != 60:
        raise AuditError(f"单双人数量应各 60，实际 {len(solos)}/{len(pairs)}")

    from collections import Counter

    option_counts = Counter(opt["text"] for e in events for opt in e["options"])
    busiest_opt, busiest_cnt = option_counts.most_common(1)[0]
    if busiest_cnt > 12:
        raise AuditError(f"同一选项跨事件重复过多（{busiest_cnt}次）：「{busiest_opt}」")


def frame_to_dict(frame: SceneFrame) -> dict:
    """将 SceneFrame 序列化为可持久化缓存的字典。"""
    return {
        "key": frame.key,
        "moment": frame.moment,
        "spot": frame.spot,
        "solo_tag": frame.solo_tag,
        "pair_tag": frame.pair_tag,
        "posture": frame.posture,
        "props": list(frame.props),
        "being_parts": list(frame.being_parts),
        "aliases": list(frame.aliases),
        "air": frame.air,
        "entry": frame.entry,
        "sighting": frame.sighting,
        "probe": frame.probe,
        "solo_turn": frame.solo_turn,
        "solo_poise": frame.solo_poise,
        "rival": {
            "claim": frame.rival.claim,
            "press": frame.rival.press,
            "rival_props": list(frame.rival.rival_props),
            "tails": dict(frame.rival.tails),
            "turns": {
                k: {
                    "action": b.action,
                    "lines": [[s, t] for s, t in b.lines],
                }
                for k, b in frame.rival.turns.items()
            },
            "poises": dict(frame.rival.poises),
        },
        "earned_cue": frame.earned_cue,
        "missed_cue": frame.missed_cue,
        "stances": {
            word: {
                "solo_choice": st.solo_choice,
                "together_choice": st.together_choice,
                "solo_results": dict(st.solo_results),
                "together_results": dict(st.together_results),
            }
            for word, st in frame.stances.items()
        },
        "stable": frame.stable,
    }


def frame_from_dict(data: dict) -> SceneFrame:
    """从缓存字典还原 SceneFrame。"""
    rival_raw = data["rival"]
    turns: dict[MeetingKind, BeatSpec] = {}
    for k in MEETING_KINDS:
        t_raw = rival_raw["turns"][k]
        turns[k] = BeatSpec(
            action=t_raw["action"],
            lines=tuple((pair[0], pair[1]) for pair in t_raw.get("lines", [])),
        )
    stances: dict[str, StanceSpec] = {}
    for _, _, word in WORDS:
        s_raw = data["stances"][word]
        stances[word] = StanceSpec(
            solo_choice=s_raw["solo_choice"],
            together_choice=s_raw["together_choice"],
            solo_results={t: s_raw["solo_results"][t] for t in TIERS},
            together_results={t: s_raw["together_results"][t] for t in TIERS},
        )
    return SceneFrame(
        key=data["key"],
        moment=data["moment"],
        spot=data["spot"],
        solo_tag=data["solo_tag"],
        pair_tag=data["pair_tag"],
        posture=data["posture"],
        props=tuple(data.get("props", ())),
        being_parts=tuple(data.get("being_parts", ())),
        aliases=tuple(data.get("aliases", ("它",))),
        air=data["air"],
        entry=data["entry"],
        sighting=data["sighting"],
        probe=data["probe"],
        solo_turn=data["solo_turn"],
        solo_poise=data["solo_poise"],
        rival=RivalScene(
            claim=rival_raw["claim"],
            press=rival_raw["press"],
            rival_props=tuple(rival_raw.get("rival_props", ())),
            tails={k: rival_raw["tails"][k] for k in MEETING_KINDS},
            turns=turns,
            poises={k: rival_raw["poises"][k] for k in MEETING_KINDS},
        ),
        earned_cue=data["earned_cue"],
        missed_cue=data["missed_cue"],
        stances=stances,
        stable=bool(data.get("stable", False)),
    )


# ---------------------------------------------------------------------------
# 样例现场卡：火山 · 热泉石沿的赤灵狐（单人：焦尾 / 双人：藏水）
# ---------------------------------------------------------------------------

SAMPLE_CHIHU_FRAME = SceneFrame(
    key="chihu",
    moment="tail",
    spot="热泉石沿",
    solo_tag="焦尾",
    pair_tag="藏水",
    posture="distant",
    props=("水囊",),
    being_parts=("焦尾", "金瞳", "赤毛"),
    aliases=("它", "赤狐", "焦尾", "狐影"),
    air="山腹吹来的硫磺热风贴着面颊，石槽底下的泉眼不时咕嘟翻起一团白雾。",
    entry="你循着山道走到火山的热泉石沿歇脚，口中干渴，伸手去解腰间半满的水囊。",
    sighting=(
        "抬眼却见几步外的干火石边蜷着一只瘦小的赤灵狐，一身赤毛挨着烫石松开了大半，"
        "唯独尾尖那一截焦黑的短毛还绷得笔直，一双金瞳正穿过白雾直直盯着你的指尖。"
    ),
    probe=(
        "你指腹刚拨松水囊木塞，囊中清水轻晃出一声微响，那只狐狸耳尖猛地一颤，刚贴石的后背当即弓起半分。"
        "你心念微动，按紧木塞将水囊敛入背后衣袖，把空着的右手摊开在身侧；"
        "它盯了片刻，紧绷的脊背才重又伏回烫石，松开的赤毛间漾出一缕温醇火灵气，顺着地脉热意丝丝贴向你空着的掌缘——"
        "原来那截焦尾早年吃过水激火毒的苦头，它怕的并非行人，而是人手里的水；受惊蹿逃之时，这口温养出的热气便会尽数缩回尾尖。"
    ),
    solo_turn=(
        "偏在这时，石槽深处的地脉猛地一鼓，泉眼翻涌起数颗滚泡，一股溢出的泉水漫过槽口裂隙，正顺着石坡往干火石下洇来。"
        "漫来的水线离它卧处已不足两尺，它鼻翼急促抽动，前爪已经支起——"
        "泉水溅上烫石激起湿沫，它立时便会弃石遁入岩缝；可你若趁乱欺身强捞，它惊惧之下那口火气照样会倒缩回焦尾。"
    ),
    solo_poise=(
        "漫出的泉水已洇湿干火石外沿，丝丝白汽腾起；你一掌按稳袖后的水囊，脚步停在石槽侧畔，"
        "赤灵狐刚放低一半的焦尾再度绷紧，聚向你掌缘的热意眼看便要散断。"
    ),
    rival=RivalScene(
        claim="这只火狐是我沿热泉一路寻来的。",
        press="泼水封住去路便能拿住它。",
        rival_props=("水袋",),
        tails={
            "stranger": "石槽另一头还站着一个人，靴尖停在湿石外，目光也落在这只狐狸身上，一直没有出声。",
            "familiar": f"石槽另一头站着{NPC}。你认出对方，对方也朝你略一点头，视线却没离开火石边。",
            "friend": f"{NPC}先一步到了石槽另一头。瞥见是你，对方紧绷的肩头松了半分，朝火石边努了努下巴，没有高声惊扰。",
            "sect": f"{NPC}也停在石槽另一头。同门照面，彼此只按袖默然一揖，目光便一齐落回火石旁。",
            "grudge": f"石槽另一头偏偏站着{NPC}。{GRUDGE_SLOT}四目隔着白雾一撞，对方嘴角冷冷一扯，视线随即钉回火石旁。",
        },
        turns={
            "stranger": BeatSpec(
                action=(
                    "偏在这时，石槽对面那人动了。那人盯着尾尖未散的焦烟，似乎将它当成了寻常畏火喜寒的野兽，"
                    "盘算着泼水逼它离石再出手擒拿——右手已探向腰间鼓胀的水袋，拇指一顶，拔开了袋口木塞。"
                ),
                lines=(),
            ),
            "familiar": BeatSpec(
                action=(
                    f"偏在这时，对面的{NPC}动了。{NPC}只见狐尾冒着焦热，并未留神你把水囊藏进袖后的动作，"
                    "右手已搭上腰间水袋拔开木塞，看架势是要扬水封住退路再上前拿狐。"
                ),
                lines=(("你", "水收起来，这只狐狸见了水转身就逃。"),),
            ),
            "friend": BeatSpec(
                action=(
                    f"偏在这时，对面的{NPC}会错了意。见你摊着空掌迟迟未曾上前，{NPC}以为你忌惮火毒烫手，"
                    "悄悄解下腰间水袋拧开塞子，想替你泼口凉水压一压狐尾的燥火。"
                ),
                lines=(
                    (NPC, "那截尾巴还烧着，我替你泼点凉水压住。"),
                    ("你", "别动水袋，见了水它立时就跑！"),
                ),
            ),
            "sect": BeatSpec(
                action=(
                    f"偏在这时，{NPC}按门中猎取火属异兽的惯例踏前半步，左手掐诀封住岩侧退路，"
                    "右手已拔开腰间水袋木塞，准备扬水逼它离石就擒。"
                ),
                lines=(
                    (NPC, "按外门旧例先扬水断火，免得它借火脉遁走。"),
                    ("你", "这只吃过水亏，水星沾石便什么都留不下。"),
                ),
            ),
            "grudge": BeatSpec(
                action=(
                    f"偏在这时，对面的{NPC}看穿了你的用意。见那缕火气正往你空摊的掌缘聚拢，"
                    f"{NPC}眼底掠过一丝冷意，故意解下腰间水袋拔掉木塞，袋口斜斜对准了狐狸身前的烫石。"
                ),
                lines=((NPC, "想等它松透了独吞这口火气？我偏叫它先见见水。"),),
            ),
        },
        poises={
            "stranger": (
                "水袋口已倾出一线寒光，那人手腕微抬；你空着的右手悬在石槽侧畔，"
                "赤灵狐金瞳骤缩，刚垂下一半的焦尾猛然绷直，贴向掌缘的热意随之发散。"
            ),
            "familiar": (
                f"水袋口已倾出一线寒光，{NPC}手腕微抬；你空着的右手悬在石槽侧畔，"
                "赤灵狐金瞳骤缩，刚垂下一半的焦尾猛然绷直，贴向掌缘的热意随之发散。"
            ),
            "friend": (
                f"水袋口已倾出一线寒光，{NPC}手腕微抬；你空着的右手悬在石槽侧畔，"
                "赤灵狐金瞳骤缩，刚垂下一半的焦尾猛然绷直，贴向掌缘的热意随之发散。"
            ),
            "sect": (
                f"水袋口已倾出一线寒光，{NPC}手腕微抬；你空着的右手悬在石槽侧畔，"
                "赤灵狐金瞳骤缩，刚垂下一半的焦尾猛然绷直，贴向掌缘的热意随之发散。"
            ),
            "grudge": (
                f"水袋口已倾出一线寒光，{NPC}手腕微抬；你空着的右手悬在石槽侧畔，"
                "赤灵狐金瞳骤缩，刚垂下一半的焦尾猛然绷直，贴向掌缘的热意随之发散。"
            ),
        },
    ),
    earned_cue="火灵气顺着热意收进你掌心",
    missed_cue="火灵气只剩一点残在焦尾上，其余没到你手上",
    stances={
        "守正": StanceSpec(
            solo_choice="守正。俯身拨拢石边干砾筑住漫来的水线，等赤灵狐自己安稳下来。",
            together_choice="守正。抬臂按住旁边那人倾倒水袋的手腕，莫教水星惊走赤灵狐。",
            solo_results={
                "huge-success": (
                    "你俯身拨拢几块干热碎砾，无声垒在裂口前将泉水引向坡下暗渠。"
                    "干石滴水未沾，赤灵狐紧绷的焦尾彻底垂落石面，醇厚的火灵气顺着热意收进你掌心；"
                    "片刻后它轻抖耳朵，安然跃回山岩深处。"
                ),
                "success": (
                    "你拨过两块扁石挡在裂口前，拦住了大半涌出的泉水，只余少许湿气散在石外。"
                    "赤灵狐盯了石沿片刻重又趴稳，焦尾缓缓松开，温润的火灵气顺着热意收进你掌心，末了一丝随风散入山谷。"
                ),
                "failure": (
                    "你伸手去搬碎砾堵水，石块磕碰声重了一分，仍有一股泉水漫过指缝溅上烫石腾起白汽。"
                    "赤灵狐浑身红毛炸起，一弓背便窜入岩后不见，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你匆忙伸脚去挡水线，靴底在湿苔上一滑，整片泉水被踏得飞溅起来直扑石面。"
                    "赤灵狐受惊尖嘶一声疾遁无踪，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
            together_results={
                "huge-success": (
                    "你横臂稳稳托住那人手腕，顺势将袋口按回原处，并摊开空掌示意狐尾异状。"
                    "那人看清赤灵狐因水气退去而彻底垂落的尾巴，默然塞回木塞退开半步；"
                    "醇厚的火灵气顺着热意收进你掌心，狐影随后从容没入岩后。"
                ),
                "success": (
                    "你及时探手拦在那人腕前，用外袍袖背挡下袋口甩出的半滴凉水，没教水星溅上烫石。"
                    "那人迟疑一瞬收住了手，赤灵狐鼻翼微松伏回原处，温润的火灵气顺着热意收进你掌心。"
                ),
                "failure": (
                    "你抬臂去拦慢了半拍，那人袋口已甩出几滴凉水啪地溅在石缘腾起白烟。"
                    "赤灵狐受惊窜进乱石深处，那人再去追扑已然落空；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你伸臂去格水袋，与那人手肘重重相撞，半袋冷水哗地泼满烫石激起漫天白雾。"
                    "赤灵狐缩成一道红影瞬息远遁，那人怔在湿石边颗粒无收；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
        ),
        "冷酷": StanceSpec(
            solo_choice="冷酷。不等泉水漫到跟前，欺身一把扣住赤灵狐后颈将它强行擒下。",
            together_choice="冷酷。趁旁边那人刚拔水塞，抢先欺身将赤灵狐一把按住带走。",
            solo_results={
                "huge-success": (
                    "你赶在泉水漫石前暴起探爪，五指如钩锁住赤灵狐后颈，将它整只提离石面塞入怀中。"
                    "只是它被扣住的一瞬剧烈挣动、尾巴死死蜷进腹下，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "success": (
                    "你疾步欺近按住赤灵狐脊背，任它扑腾抓挠也将它强行拢入袖笼带离石沿。"
                    "它惊惧之下皮毛紧缩，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "failure": (
                    "你猛扑过去抓拿赤灵狐，指尖只擦到一撮红毛，靴尖已带起一串泉水溅上石面。"
                    "它借势一蹬石沿钻进岩隙，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你强行探爪去扣赤灵狐，它在水汽袭来的一瞬甩尾扫得你掌骨生疼，扭身窜入火山裂谷。"
                    "你空手立在湿石边，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
            together_results={
                "huge-success": (
                    "你趁那人水袋尚未倾倒，身形暴起越过石槽，一把扣住赤灵狐后颈收入袖笼，冷眼逼得那人按袋退开。"
                    "怀中幼兽惊惧蜷尾，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "success": (
                    "你抢在那人扬手前欺身抄起赤灵狐，侧肩撞开那人探来的手臂，径直退上山道。"
                    "只是强擒之下它浑身紧绷，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "failure": (
                    "你飞身去抓赤灵狐，那人见状急甩水袋阻拦，冷水与掌风同时落向石沿。"
                    "红影受惊从你们指缝间疾窜逃脱，那人脸色铁青；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你强行越石去夺赤灵狐，被那人横肘一格带翻水袋，冷水浇灭了石面余温。"
                    "狐影早逃得不见踪迹，你与那人双双落空；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
        ),
        "热血": StanceSpec(
            solo_choice="热血。跨前一步以靴侧挡住漫来的泉水，替赤灵狐护住那块干火石。",
            together_choice="热血。闪身横在火石与水袋之间，用后背替赤灵狐挡下泼来的水气。",
            solo_results={
                "huge-success": (
                    "你一步跨进石槽浅流，以靴侧硬生生截断漫来的水势，任滚烫泉水浸湿靴帮而右手纹丝不动。"
                    "赤灵狐望见水线退却，垂下尾巴安静贴住干石，精纯的火灵气顺着热意收进你掌心。"
                ),
                "success": (
                    "你横脚踏在裂口外侧挡开大半水流，裤脚沾满湿泥，总算保住了干石干燥。"
                    "赤灵狐警惕稍减，重新伏低脊背，温热的火灵气顺着热意收进你掌心。"
                ),
                "failure": (
                    "你抢步踏入石槽挡水，落脚太猛反而激起一蓬水花溅向石边。"
                    "赤灵狐竖起耳朵跃入乱石背后，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你纵身去堵槽口裂隙，被滚烫泉水烫得身形一歪，带起大片水沫扑湿了整块火石。"
                    "赤灵狐瞬间逃入山腹暗缝，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
            together_results={
                "huge-success": (
                    "你一步跨到烫石前侧，以左肩外袍尽数兜住那人甩出的几滴凉水，右手依旧空摊在身侧不曾逼近半寸。"
                    "水星被你后背挡绝，赤灵狐缓缓垂平尾巴，精纯的火灵气顺着热意收进你掌心；那人见状讪然垂手，不再妄动。"
                ),
                "success": (
                    "你侧身横在石沿前，拿衣摆遮断水袋方向袭来的湿风，靴底稳稳钉在槽边。"
                    "赤灵狐未被水气惊扰，松弛的皮毛间吐出温煦气机，火灵气顺着热意收进你掌心，那人也慢慢按下了袋口。"
                ),
                "failure": (
                    "你抢步去挡水袋，衣袂带起的急风先惊动了赤灵狐，那人指间水珠又擦过你肩头落在石畔。"
                    "它当即夹尾跃入岩缝，那人追之不及；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你猛冲过去横身遮护，脚下踏中湿苔身形一晃，反将那人撞得水袋脱手砸在石旁。"
                    "冷水四溅中赤灵狐瞬息逃得无影无踪，那人拂袖冷立；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
        ),
        "贪婪": StanceSpec(
            solo_choice="贪婪。解下外袍兜头罩向赤灵狐，连兽带身下火石一并拢为己有。",
            together_choice="贪婪。抢在旁边那人泼水之前扬袍罩向赤灵狐，要分便拿别物来换。",
            solo_results={
                "huge-success": (
                    "你抖开外袍迎风一罩，将赤灵狐连同身下那块温热火石一并裹入袍中捆紧。"
                    "只是袍内幼兽瑟缩发抖、死死夹紧尾巴，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "success": (
                    "你扬起外袍将赤灵狐兜入怀里，石块虽滚落槽边，兽身已被你牢牢按住。"
                    "它受困之下毛发倒竖，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "failure": (
                    "你贪图连石带兽一网打尽，外袍被石棱挂住一角，赤灵狐趁隙从袍底钻出窜入山岩。"
                    "你只捞回一件沾湿的外袍，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你扑身扬袍猛罩，袍角扫进石槽带起大片热水浇在火石上。"
                    "赤灵狐受惊撕裂袍边遁走，你两手空空立在雾里，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
            together_results={
                "huge-success": (
                    "你抖开外袍抢先罩住赤灵狐拢回怀中，反手逼住那人水袋，沉声要对方拿灵物来抵。"
                    "那人投鼠忌器只得退让，可袍中幼兽早已惊缩成团，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "success": (
                    "你扬袍将赤灵狐裹走，横身卡住山道不给那人插手之机，那人捏着水袋恨恨罢手。"
                    "只是袍内火意早已内敛，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "failure": (
                    "你扬袍去罩赤灵狐，那人不甘示弱扬手泼水相争，袍角被冷水打湿沉了一沉。"
                    "红影贴地溜入乱石，你与那人面面相觑；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你张袍既想裹住赤灵狐又想逼退那人，反被那人一水袋砸中袍面，湿重布料当头滑落。"
                    "等扯开外袍时石边早已空无一物，那人冷笑离去；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
        ),
        "厚德": StanceSpec(
            solo_choice="厚德。取扁石将泉水轻轻导回暗渠，让赤灵狐留在原地，只沾一缕散出的余温。",
            together_choice="厚德。低声点破水气之忌劝住旁边那人，让赤灵狐留在原地，只取石外一缕余温。",
            solo_results={
                "huge-success": (
                    "你隔着三步用石片斜插槽口，悄无声息将溢水引入暗渠，始终未踏入它戒备之地半步。"
                    "赤灵狐舒展四肢安心贴石假寐，散逸出的火灵气顺着热意收进你掌心，人与兽各自相安。"
                ),
                "success": (
                    "你轻拨石片引开大半漫水，退回石槽外静立守候，不曾惊扰分毫。"
                    "赤灵狐望了你一眼便垂下眼帘，柔和的火灵气顺着热意收进你掌心。"
                ),
                "failure": (
                    "你想隔远引开水流，石片却未卡稳，泉水依旧漫过槽边打湿了火石一角。"
                    "赤灵狐警觉起身退入岩后，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你投出石片想堵住裂口，石片偏斜溅起一串水珠落向烫石。"
                    "赤灵狐受惊一跃而去，火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
            together_results={
                "huge-success": (
                    "你指了指尾尖旧焦痕，低声向那人道破它畏水缩气的习性，自己先一步后撤以示无意独吞。"
                    "那人恍然塞紧袋口一并退开，赤灵狐安然伏石吐纳，散出的火灵气顺着热意收进你掌心。"
                ),
                "success": (
                    "你摊开空掌向那人比了个止步手势，自己先退半步留出余地。"
                    "那人犹疑片刻终究按住了袋塞，赤灵狐慢慢松下脊背，温和的火灵气顺着热意收进你掌心。"
                ),
                "failure": (
                    "你好言示意勿动水袋，那人却疑心你想独得，指尖终究漏出两滴凉水落在石前。"
                    "赤灵狐倏地缩身钻入岩隙，那人这才懊恼收手；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
                "huge-failure": (
                    "你后退半步劝那人收起水袋，那人非但不信，反而扬手一泼想抢先逼狐入套。"
                    "白汽升腾间赤灵狐早已不见踪影，那人空手悻悻而立；火灵气只剩一点残在焦尾上，其余没到你手上。"
                ),
            },
        ),
    },
)


def build_sample_pair() -> list[dict]:
    """用重构后的生成器渲染赤灵狐单人与双人两条完整样例。"""
    beings = load_world()
    being = beings[SAMPLE_CHIHU_FRAME.key]
    solo = render_novel_event(being, SAMPLE_CHIHU_FRAME, "炼气", "后期", together=False)
    together = render_novel_event(being, SAMPLE_CHIHU_FRAME, "炼气", "后期", together=True)
    return [solo, together]
