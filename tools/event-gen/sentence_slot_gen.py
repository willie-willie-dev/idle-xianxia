"""按句拆分的四页小说奇遇填空引擎（Sentence-Slot Framework）。

以《热泉石沿的赤灵狐·焦尾 / 藏水》为母版，把四页正文与五种性格应对拆分为固定句子栏位，
根据【地方（PlaceSlot）】【奇遇对象与场面（BeingSlot × MomentSlot）】【主角属性（ProtagonistSlot + 五行性格）】三维填空：

- 第 1 页【起 · 偶遇与异相】
  S1 灵地气口句：{气候触感}，{场点动态声色}。
  S2 主角入场句：你{境界步态}走到{灵地}的{场点}{入场动因与随身动作}。
  S3 初见异相句：{视物起势}却见{栖位}{姿态动词}着{量词修饰}{奇物名}，{常态半面}，唯独{反常紧绷异相}，{感应落点}。
- 第 2 页【承 · 试探与识破】
  S4 微触惊动句：你{无意微触与微响}，{短指代}{受激微颤与戒备反应}。
  S5 收敛顺势句：你{境界心念}，{收敛自身气机}，{收起忌讳之举}，{摊掌/悬指受气姿态}；
  S6 气机浮现句：{代词}{观察片刻重归舒缓}，{气机涌出部位}漾出一缕{境界气感}{属性}灵气，顺着{传导媒介}丝丝贴向你{受气部位}——
  S7 识破机理句：原来{习性根由}，{代词}怕的并非{表面误解}，而是{真正忌讳}；{受惊失度之时}，这口温养出的{气感短称}便会{散失归宿}。
- 第 3 页【转 · 临界之变】
  单人 S8 地脉异变句 + S9 咫尺倒计句 + S10 放任与强取两难句；
  双人 R2–R6 五种关系介入句（生人误判 / 熟识漏看 / 朋友好心会错意 / 同门按旧例出手 / 仇敌看穿蓄意搅局）。
- 第 4 页【合 · 抉择分岔】
  单人 S11 / 双人 R7：险势触沿、主角定身、奇物复绷、气机将断的四分句临界定格。
"""

from __future__ import annotations

from dataclasses import dataclass

from novel_event_gen import (
    GRUDGE_SLOT,
    MEETING_KINDS,
    NPC,
    BeatSpec,
    MeetingKind,
    Posture,
    RivalScene,
    SceneFrame,
    StanceSpec,
)


@dataclass(frozen=True)
class PlaceSlot:
    """维度一：地方（七大灵地的气候触感、空气介质与险境底色）。"""

    land_id: str
    land_name: str
    climate_feel: str     # S1 默认气候触感，如「山腹吹来的硫磺热风贴着面颊」
    air_medium: str       # 隔空介质词，如「白雾」「井雾」「浓雾」「清寒矿气」
    scatter_into: str     # 余气散入何处，如「山谷」「林雾」「夜色」「乱石」


@dataclass(frozen=True)
class ProtagonistSlot:
    """维度三：主角境界与阶位属性（步态、心念、敛息方式、灵气感知与临危定力）。"""

    realm: str
    stage: str
    travel_way: str       # S2 行路步态
    mind_cue: str         # S5 心念反应
    aura_hold: str        # S5 收敛自身修为气息的方式
    qi_adj: str           # S6 灵气感知质地
    poise_hold: str       # S11 临危定身细节
    hand_steady: str      # 施为时的手腕气度


@dataclass(frozen=True)
class BeingSlot:
    """维度二（上）：24 奇遇对象的本相、习性因果、关系误读与五性施为底座。"""

    key: str
    posture: Posture
    props: tuple[str, ...]
    rival_props: tuple[str, ...]
    being_parts: tuple[str, ...]
    aliases: tuple[str, ...]
    short_ref: str                # 不含全名的指代，如「那只狐狸」「那绺黑藤」「那盏铜灯」
    quant_adj: str                # S3 量词修饰，如「一只瘦小的」「一绺墨黑修长的」
    pose_verb: str                # S3 栖止动词，如「蜷」「垂」「立」「伏」「搁」「悬」
    qi_kind: str                  # 灵气种类，如「火」「水木」「清金」「厚土」「空明」「混元」
    qi_short: str                 # 气感短称，如「热气」「水泽清气」「清寒气机」
    qi_channel: str               # S6 传导媒介，如「地脉热意」「井口水雾」「石脉清寒」
    retract_act: str              # S5 收敛忌讳的共性动作
    hand_pose: str                # S5 摊掌/悬指受气姿态
    receive_spot: str             # S6 接收灵气的部位（<=5字，如「空着的掌缘」「悬停的指节」）
    origin_cause: str             # S7 「原来……」习性来由
    false_fear: str               # S7 「怕的并非……」表面误解
    true_taboo: str               # S7 「而是……」真正忌讳
    trigger_when: str             # S7 「……之时」触发条件
    qi_loss_way: str              # S7/S10 灵气缩散方式，如「尽数缩回尾尖」「枯锁在卷叶里」
    earned_cue: str               # 做成结算灵气归身句（不含全名）
    missed_cue: str               # 未做成结算灵气只剩一点句（含「只剩一点」，不含全名）
    # 双人五种关系的认知模板槽
    stranger_as: str              # 生人误当成何物
    friend_worry: str             # 朋友误以为你忌惮/受困何事
    sect_rule: str                # 同门按门中何种惯例行事
    # 五种性格的物理施为构件
    rival_wrist_ref: str          # 对方出手部位/器物，如「倾倒水袋的手腕」「探向栏外的手背」
    rival_retract: str            # 对方醒悟后收手动作，如「塞回木塞」「敛袖收指」
    rival_leak: str               # 失手时对方漏出的余劲，如「几滴凉水」「一缕指风」
    cold_grab_how: str            # 冷酷强取部位与手法，如「五指如钩锁住后颈提离石面」
    hot_shield_part: str          # 热血硬扛部位，如「左肩外袍与靴侧」「前踏的靴帮与手背」
    greed_bonus: str              # 贪婪顺带一并拢走的载体/外物，如「身下那块温热火石」
    calm_full: str                # 大成时奇物舒展之态（不含全名）
    calm_ok: str                  # 做成时奇物渐稳之态（不含全名）
    peaceful_tail: str            # 大成末尾余韵（不含全名）
    seized_recoil: str            # 被强取入怀时紧缩锁气之态（不含全名）
    escape_spoil: str             # 失手时受惊遁走或损毁之态（不含全名）
    heavy_ruin: str               # 大败时彻底溃散远遁之态（不含全名）


@dataclass(frozen=True)
class MomentSlot:
    """维度二（下）：60 个具体场面的分镜栏位（填出同一奇物不同时刻的具体画面与冲突）。"""

    key: str
    moment: str
    spot: str
    solo_tag: str
    pair_tag: str
    # 第 1 页【起】分镜
    s1_phenomenon: str            # S1 后半场点声色
    s2_errand: str                # S2 入场动因与随身动作（含 BeingSlot.props）
    s3_sight_verb: str            # S3 视物起势，如「抬眼」「垂眸」「侧目」「凝眸」
    s3_perch: str                 # S3 栖位细节
    s3_normal: str                # S3 常态半面
    s3_anomaly: str               # S3 「唯独……」异相细节
    s3_gaze: str                  # S3 末尾感应/视线细节
    # 第 2 页【承】分镜
    s4_touch: str                 # S4 无意微触与声息
    s4_reflex: str                # S4 奇物即时戒备反射
    s6_settle: str                # S6 奇物重归舒缓的动作
    s6_qi_from: str               # S6 灵气从何处漾出
    # 第 3 页【转】分镜
    s8_surge: str                 # S8 单人环境异变
    s9_countdown: str             # S9 单人逼近尺许与躁动征兆
    s10_unstopped: str            # S10 放任不管的直接后果
    s10_abandon: str              # S10 奇物弃离或损毁动作
    s10_force: str                # S10 贸然强取动作
    # 第 4 页【合】分镜
    s11_edge: str                 # S11 险势触沿画面
    s11_hold: str                 # S11 主角按稳随身物/收手细节
    s11_relapse: str              # S11 奇物复又绷紧的部位动态
    # 双人分镜
    claim: str
    press: str
    peer_side: str                # 对方所立方位
    peer_stand: str               # 对方落脚站姿
    visible_clue: str             # 对方眼见的表面线索
    rival_move: str               # 对方出手的标志性动作（含 rival_props）
    stranger_plan: str            # 生人盘算
    familiar_plan: str            # 熟识打算
    warn_familiar: str            # 提醒熟识的话
    friend_act: str               # 朋友好心相助的动作
    friend_goal: str              # 朋友想替你做的事
    friend_line: str              # 朋友对白
    warn_friend: str              # 劝阻朋友的话
    sect_prep: str                # 同门起手式
    sect_goal: str                # 同门目标
    sect_line: str                # 同门对白
    warn_sect: str                # 纠正同门的话
    grudge_act: str               # 仇敌蓄意破坏动作
    grudge_line: str              # 仇敌冷言对白
    r7_imminent: str              # 双人定格：逼近一线之象
    # 五性贴景手法短栏位（确保 60 场面选项与过招各具现场细节）
    up_solo_how: str              # 守正单人如何化解环境异变（如「俯身拨拢干热碎砾筑住水线」）
    up_solo_part_how: str         # 守正单人做成（挡住大半）说法
    up_solo_slip: str             # 守正单人失手说法
    up_solo_blunder: str          # 守正单人大败说法
    up_pair_how: str              # 守正双人如何截停那人（如「抬臂按住旁边那人倾倒水袋的手腕」）
    cold_solo_how: str            # 冷酷单人如何强取（如「不等漫水到跟前欺身扣住后颈」）
    hot_solo_how: str             # 热血单人如何以身硬挡（如「跨入浅流以靴侧硬生生截断漫水」）
    kind_solo_how: str            # 厚德单人如何隔远疏导（如「隔着三步用扁石将溢水轻轻导回暗渠」）
    s1_climate_override: str = "" # 可选覆盖灵地默认气候句
    stable: bool = False


PLACE_SLOTS: dict[str, PlaceSlot] = {
    "metal-vein": PlaceSlot("metal-vein", "金脉", "岩隙间吹来的庚金寒风刮过指骨", "清寒矿雾", "幽深矿谷"),
    "wood-grove": PlaceSlot("wood-grove", "青林", "林深处漫出的草木湿雾沾凉面颊", "林间白雾", "层叠林霭"),
    "spirit-spring": PlaceSlot("spirit-spring", "灵泉", "泉眼翻涌的沁凉水汽贴着石面漫开", "井口水雾", "石栏清风"),
    "volcano": PlaceSlot("volcano", "火山", "山腹吹来的硫磺热风贴着面颊", "白雾热浪", "山谷热风"),
    "earth-field": PlaceSlot("earth-field", "厚土", "旷野裂隙升起的干燥地气烘着靴底", "干热浮尘", "旷野夜风"),
    "void-rift": PlaceSlot("void-rift", "空寂", "裂谷四周静得半丝风声也无，连落足都听不见回响", "无声寂霭", "空旷石坪"),
    "chaos-sea": PlaceSlot("chaos-sea", "混沌", "乱石间两色折光交错游移，连衣角影子都忽深忽浅", "游移折光", "乱石罅隙"),
}

PROTAGONIST_SLOTS: dict[tuple[str, str], ProtagonistSlot] = {
    ("炼气", "前期"): ProtagonistSlot("炼气", "前期", "循着山径", "心念微动", "放轻胸口粗浅呼吸", "清润", "稳住步子屏住鼻息", "极快而稳地"),
    ("炼气", "中期"): ProtagonistSlot("炼气", "中期", "沿着窄径", "心头一省", "收住指端微躁的气感", "温润", "按稳呼吸定住下盘", "沉腕稳准地"),
    ("炼气", "后期"): ProtagonistSlot("炼气", "后期", "循着山道", "心念微动", "敛住经脉外散的气息", "温醇", "凝神收息停稳步履", "轻巧沉稳地"),
    ("筑基", "前期"): ProtagonistSlot("筑基", "前期", "敛息循路", "神思微转", "敛去筑基修士的外放气机", "清醇", "气沉丹田稳立不摇", "举重若轻地"),
    ("筑基", "中期"): ProtagonistSlot("筑基", "中期", "踏石轻行", "心下雪亮", "将护体清气尽数收入袖内", "醇和", "足底生根般静驻原处", "不动声色地"),
    ("筑基", "后期"): ProtagonistSlot("筑基", "后期", "缓步循脉", "念头一转", "压平周身灵力细微波动", "绵密", "敛尽声息定在半步外", "分毫不差地"),
    ("金丹", "前期"): ProtagonistSlot("金丹", "前期", "敛去威压信步", "神念微凝", "将金丹气机收得滴水不漏", "精纯", "收摄丹息静立原地", "顺势无声地"),
    ("金丹", "中期"): ProtagonistSlot("金丹", "中期", "负手缓行", "心神一照", "敛去一身浑厚丹元如寻常行客", "凝练", "凝定神意半寸不逾", "从容笃定地"),
    ("金丹", "后期"): ProtagonistSlot("金丹", "后期", "敛尽丹光徐行", "灵台微映", "把内景丹火压得平寂无波", "浑厚", "气息内敛稳驻原处", "沉凝圆融地"),
}


def build_sentence_slot_frame(
    being_info: dict,
    place: PlaceSlot,
    b_slot: BeingSlot,
    m_slot: MomentSlot,
    p_slot: ProtagonistSlot,
) -> SceneFrame:
    """按 11 句固定栏位与双人/五性扩展栏位组装完整 SceneFrame。"""
    name = being_info["name"]
    land = being_info["landName"]
    climate = m_slot.s1_climate_override or place.climate_feel

    # === 第 1 页【起 · 偶遇与异相】：S1 + S2 + S3 ===
    s1_air = f"{climate}，{m_slot.s1_phenomenon}。"
    s2_entry = f"你{p_slot.travel_way}走到{land}的{m_slot.spot}{m_slot.s2_errand}。"
    s3_sighting = (
        f"{m_slot.s3_sight_verb}却见{m_slot.s3_perch}{b_slot.pose_verb}着{b_slot.quant_adj}{name}，"
        f"{m_slot.s3_normal}，唯独{m_slot.s3_anomaly}，{m_slot.s3_gaze}。"
    )

    # === 第 2 页【承 · 试探与识破】：S4 + S5 + S6 + S7 ===
    s4 = f"你{m_slot.s4_touch}，{b_slot.short_ref}{m_slot.s4_reflex}。"
    s5 = f"你{p_slot.mind_cue}，{p_slot.aura_hold}，{b_slot.retract_act}，{b_slot.hand_pose}；"
    s6 = (
        f"它{m_slot.s6_settle}，{m_slot.s6_qi_from}漾出一缕{p_slot.qi_adj}{b_slot.qi_kind}灵气，"
        f"顺着{b_slot.qi_channel}丝丝贴向你{b_slot.receive_spot}——"
    )
    s7 = (
        f"原来{b_slot.origin_cause}，它怕的并非{b_slot.false_fear}，而是{b_slot.true_taboo}；"
        f"{b_slot.trigger_when}，这口温养出的{b_slot.qi_short}便会{b_slot.qi_loss_way}。"
    )
    probe = f"{s4}{s5}{s6}{s7}"

    # === 第 3 页【转 · 临界之变】（单人：S8 + S9 + S10） ===
    s8 = f"偏在这时，{m_slot.s8_surge}。"
    s9 = f"{m_slot.s9_countdown}——"
    s10 = (
        f"{m_slot.s10_unstopped}，它立时便会{m_slot.s10_abandon}；"
        f"可你若{m_slot.s10_force}，惊扰之下那口{b_slot.qi_short}照样会{b_slot.qi_loss_way}。"
    )
    solo_turn = f"{s8}{s9}{s10}"

    # === 第 4 页【合 · 抉择分岔】（单人：S11） ===
    solo_poise = (
        f"{m_slot.s11_edge}；你{m_slot.s11_hold}，{p_slot.poise_hold}，脚步停在{m_slot.spot}侧畔，"
        f"{name}{m_slot.s11_relapse}，聚向指掌间的气机眼看便要散断。"
    )

    # === 双人照面尾句（R1）与五种关系介入句（R2–R7） ===
    tails: dict[MeetingKind, str] = {
        "stranger": f"{m_slot.peer_side}还站着一个人，{m_slot.peer_stand}，目光也落在{b_slot.short_ref}身上，一直没有出声。",
        "familiar": f"{m_slot.peer_side}站着{NPC}。你认出对方，对方也朝你略一点头，视线却没离开{b_slot.short_ref}。",
        "friend": f"{NPC}先一步到了{m_slot.peer_side}。瞥见是你，对方紧绷的肩头松了半分，朝{b_slot.short_ref}努了努下巴，没有高声惊扰。",
        "sect": f"{NPC}也停在{m_slot.peer_side}。同门照面，彼此只按袖默然一揖，目光便一齐落回{b_slot.short_ref}旁。",
        "grudge": f"{m_slot.peer_side}偏偏站着{NPC}。{GRUDGE_SLOT}四目隔着{place.air_medium}一撞，对方嘴角冷冷一扯，视线随即钉回{b_slot.short_ref}旁。",
    }

    turns: dict[MeetingKind, BeatSpec] = {
        "stranger": BeatSpec(
            action=(
                f"偏在这时，{m_slot.peer_side}那人动了。那人盯着{m_slot.visible_clue}，"
                f"似乎将它当成了{b_slot.stranger_as}，盘算着{m_slot.stranger_plan}——{m_slot.rival_move}。"
            ),
            lines=(),
        ),
        "familiar": BeatSpec(
            action=(
                f"偏在这时，对面的{NPC}动了。{NPC}只见{m_slot.visible_clue}，"
                f"并未留神你方才敛手退让的分寸，{m_slot.rival_move}，看架势是要{m_slot.familiar_plan}。"
            ),
            lines=(("你", m_slot.warn_familiar),),
        ),
        "friend": BeatSpec(
            action=(
                f"偏在这时，对面的{NPC}会错了意。见你停手迟迟未曾上前，"
                f"{NPC}以为你{b_slot.friend_worry}，悄悄{m_slot.friend_act}，想替你{m_slot.friend_goal}。"
            ),
            lines=((NPC, m_slot.friend_line), ("你", m_slot.warn_friend)),
        ),
        "sect": BeatSpec(
            action=(
                f"偏在这时，{NPC}按门中{b_slot.sect_rule}的惯例踏前半步，"
                f"{m_slot.sect_prep}，{m_slot.rival_move}，准备{m_slot.sect_goal}。"
            ),
            lines=((NPC, m_slot.sect_line), ("你", m_slot.warn_sect)),
        ),
        "grudge": BeatSpec(
            action=(
                f"偏在这时，对面的{NPC}看穿了你的用意。见那缕气机正往你这边聚拢，"
                f"{NPC}眼底掠过一丝冷意，故意{m_slot.grudge_act}。"
            ),
            lines=((NPC, m_slot.grudge_line),),
        ),
    }

    poises: dict[MeetingKind, str] = {
        kind: (
            f"{m_slot.r7_imminent}，{'那人' if kind == 'stranger' else NPC}手腕微抬；"
            f"你右手悬在{m_slot.spot}侧畔，{name}{m_slot.s11_relapse}，贴向指掌间的气机随之发散。"
        )
        for kind in MEETING_KINDS
    }

    # === 五种性格属性：选项栏位 + 四档结果双句栏位 ===
    earned = b_slot.earned_cue.rstrip("。")
    missed = b_slot.missed_cue.rstrip("。")

    stances: dict[str, StanceSpec] = {
        "守正": StanceSpec(
            solo_choice=f"守正。{m_slot.up_solo_how}，等{name}自己安稳下来。",
            together_choice=f"守正。{m_slot.up_pair_how}，莫教妄动惊损{name}。",
            solo_results={
                "huge-success": (
                    f"你{p_slot.hand_steady}{m_slot.up_solo_how}。"
                    f"{name}{b_slot.calm_full}，醇厚的{earned}；片刻后{b_slot.peaceful_tail}。"
                ),
                "success": (
                    f"你{m_slot.up_solo_part_how}。"
                    f"{name}{b_slot.calm_ok}，温润的{earned}，末了一丝随风散入{place.scatter_into}。"
                ),
                "failure": (
                    f"你{m_slot.up_solo_slip}。"
                    f"{name}{b_slot.escape_spoil}，{missed}。"
                ),
                "huge-failure": (
                    f"你{m_slot.up_solo_blunder}。"
                    f"{name}{b_slot.heavy_ruin}，{missed}。"
                ),
            },
            together_results={
                "huge-success": (
                    f"你横臂稳稳托住那人{b_slot.rival_wrist_ref}，并摊掌示意异状。"
                    f"那人看清{name}{b_slot.calm_full}，默然{b_slot.rival_retract}退开半步；醇厚的{earned}。"
                ),
                "success": (
                    f"你及时探手拦在那人腕前，用外袍袖背挡下{b_slot.rival_leak}。"
                    f"那人迟疑一瞬收住了手，{name}{b_slot.calm_ok}，温润的{earned}。"
                ),
                "failure": (
                    f"你抬臂去拦慢了半拍，那人指间已漏出{b_slot.rival_leak}落向近旁。"
                    f"{name}{b_slot.escape_spoil}，那人再去追取已然落空；{missed}。"
                ),
                "huge-failure": (
                    f"你伸臂去格{b_slot.rival_wrist_ref}，与那人手肘重重相撞掀起大片乱势。"
                    f"{name}{b_slot.heavy_ruin}，那人怔在原地颗粒无收；{missed}。"
                ),
            },
        ),
        "冷酷": StanceSpec(
            solo_choice=f"冷酷。{m_slot.cold_solo_how}，将{name}强行取下。",
            together_choice=f"冷酷。趁旁边那人刚朝{m_slot.spot}出手，抢先将{name}一把收走。",
            solo_results={
                "huge-success": (
                    f"你{m_slot.cold_solo_how}，{b_slot.cold_grab_how}，将{name}干脆收入怀中。"
                    f"只是被扣住的一瞬{b_slot.seized_recoil}，{missed}。"
                ),
                "success": (
                    f"你疾步欺近硬行出手，将{name}强拢入袖笼带离{m_slot.spot}。"
                    f"受迫之下{b_slot.seized_recoil}，{missed}。"
                ),
                "failure": (
                    f"你猛扑过去强取{name}，指尖只擦到边缘，脚下反带起一阵乱势。"
                    f"{b_slot.escape_spoil}，{missed}。"
                ),
                "huge-failure": (
                    f"你强行探爪去扣{name}，异变骤起间反震得你掌骨发麻。"
                    f"{b_slot.heavy_ruin}，你空手立在{m_slot.spot}边，{missed}。"
                ),
            },
            together_results={
                "huge-success": (
                    f"你趁那人尚未落手，身形暴起越过{m_slot.spot}，{b_slot.cold_grab_how}收走{name}，冷眼逼得那人退开。"
                    f"只是怀中{b_slot.seized_recoil}，{missed}。"
                ),
                "success": (
                    f"你抢在那人扬手前欺身抄起{name}，侧肩撞开那人探来的手臂径直退开。"
                    f"只是强收之下{b_slot.seized_recoil}，{missed}。"
                ),
                "failure": (
                    f"你飞身去夺{name}，那人见状急忙横手阻拦，两股劲风同时落向{m_slot.spot}。"
                    f"{b_slot.escape_spoil}，那人脸色铁青；{missed}。"
                ),
                "huge-failure": (
                    f"你强行越步去夺{name}，被那人横肘一格带翻周边器物。"
                    f"{b_slot.heavy_ruin}，你与那人双双落空；{missed}。"
                ),
            },
        ),
        "热血": StanceSpec(
            solo_choice=f"热血。{m_slot.hot_solo_how}，替{name}硬挡住逼来的险情。",
            together_choice=f"热血。闪身横在{m_slot.spot}与那人之间，用{b_slot.hot_shield_part}替{name}挡下{b_slot.rival_leak}。",
            solo_results={
                "huge-success": (
                    f"你{m_slot.hot_solo_how}，任凭冲击落在{b_slot.hot_shield_part}上，右手却纹丝不动。"
                    f"{name}{b_slot.calm_full}，精纯的{earned}。"
                ),
                "success": (
                    f"你以{b_slot.hot_shield_part}挡开大半逼来的异动，衣角狼狈却保住了栖处安稳。"
                    f"{name}警惕稍减，{b_slot.calm_ok}，温热的{earned}。"
                ),
                "failure": (
                    f"你抢步上前硬挡，落脚太猛反而激起一阵震荡扑向近旁。"
                    f"{name}{b_slot.escape_spoil}，{missed}。"
                ),
                "huge-failure": (
                    f"你纵身去堵险口，身形一歪反带起大片乱流扑满栖处。"
                    f"{name}{b_slot.heavy_ruin}，{missed}。"
                ),
            },
            together_results={
                "huge-success": (
                    f"你一步跨到前侧，以{b_slot.hot_shield_part}尽数兜住那人带起的{b_slot.rival_leak}，右手依旧虚摊不曾逼近半寸。"
                    f"{name}{b_slot.calm_full}，精纯的{earned}；那人见状讪然垂手。"
                ),
                "success": (
                    f"你侧身横在{m_slot.spot}前，拿衣摆遮断那人方向的{b_slot.rival_leak}，靴底稳钉原处。"
                    f"{name}未被惊扰，{b_slot.calm_ok}，{earned}，那人也慢慢收了手。"
                ),
                "failure": (
                    f"你抢步去挡那人，衣袂带起的急风先惊动了{name}，那人指间{b_slot.rival_leak}又擦肩落向石畔。"
                    f"{b_slot.escape_spoil}，那人追之不及；{missed}。"
                ),
                "huge-failure": (
                    f"你猛冲过去横身遮护，脚下一晃反将那人撞得失手砸乱现场。"
                    f"混乱中{name}{b_slot.heavy_ruin}，那人拂袖冷立；{missed}。"
                ),
            },
        ),
        "贪婪": StanceSpec(
            solo_choice=f"贪婪。解下外袍罩向{name}，连同{b_slot.greed_bonus}一并拢为己有。",
            together_choice=f"贪婪。抢在旁边那人得手前于{m_slot.spot}扬袍罩向{name}，要分便拿别物来换。",
            solo_results={
                "huge-success": (
                    f"你抖开外袍迎风一罩，将{name}连同{b_slot.greed_bonus}一并裹入袍中捆紧。"
                    f"只是袍内{b_slot.seized_recoil}，{missed}。"
                ),
                "success": (
                    f"你扬起外袍将{name}兜入怀里，{b_slot.greed_bonus}虽滑落旁侧，本体已被你牢牢按住。"
                    f"受困之下{b_slot.seized_recoil}，{missed}。"
                ),
                "failure": (
                    f"你贪图连{b_slot.greed_bonus}与{name}一网打尽，外袍被棱角挂住一角。"
                    f"趁这一滞{b_slot.escape_spoil}，你只捞回空袍，{missed}。"
                ),
                "huge-failure": (
                    f"你扑身扬袍猛罩{name}，袍角扫翻周边反激起大片乱势。"
                    f"{b_slot.heavy_ruin}，你两手空空立在{place.air_medium}里，{missed}。"
                ),
            },
            together_results={
                "huge-success": (
                    f"你抖开外袍抢先罩住{name}拢回怀中，反手逼住那人{b_slot.rival_wrist_ref}，沉声要那人拿灵物来抵。"
                    f"那人投鼠忌器只得退让，可袍内{b_slot.seized_recoil}，{missed}。"
                ),
                "success": (
                    f"你扬袍将{name}裹走，横身卡住退路不给那人插手之机，那人恨恨罢手。"
                    f"只是袍内气机早已内敛，{missed}。"
                ),
                "failure": (
                    f"你扬袍去罩{name}，那人不甘示弱出手相争，袍角被{b_slot.rival_leak}打沉了一分。"
                    f"{b_slot.escape_spoil}，你与那人面面相觑；{missed}。"
                ),
                "huge-failure": (
                    f"你张袍既想裹住{name}又想逼退那人，反被那人一记横格震落湿重衣袍。"
                    f"等扯开外袍时早已空无一物，那人冷笑离去；{missed}。"
                ),
            },
        ),
        "厚德": StanceSpec(
            solo_choice=f"厚德。{m_slot.kind_solo_how}，让{name}留在原地，只沾一缕散出的余韵。",
            together_choice=f"厚德。在{m_slot.spot}旁低声点破忌讳劝住那人，让{name}留在原地。",
            solo_results={
                "huge-success": (
                    f"你{m_slot.kind_solo_how}，始终未踏入它戒备之地半步。"
                    f"{name}{b_slot.calm_full}，散逸出的{earned}，彼此各自相安。"
                ),
                "success": (
                    f"你轻手化解大半异动，退回{m_slot.spot}外侧静立守候，不曾惊扰分毫。"
                    f"{name}{b_slot.calm_ok}，柔和的{earned}。"
                ),
                "failure": (
                    f"你想隔远疏导险情，借物却未卡稳，余波依旧擦过{m_slot.spot}一角。"
                    f"{name}{b_slot.escape_spoil}，{missed}。"
                ),
                "huge-failure": (
                    f"你隔远抛石想挡住变故，落点偏斜反而惊动了栖处。"
                    f"{name}{b_slot.heavy_ruin}，{missed}。"
                ),
            },
            together_results={
                "huge-success": (
                    f"你指了指异相所在，低声向那人道破忌讳，自己先一步后撤半步以示无意独吞。"
                    f"那人恍然{b_slot.rival_retract}一并退开，{name}{b_slot.calm_full}，散出的{earned}。"
                ),
                "success": (
                    f"你摊开空掌向那人比了个止步手势，自己先退半步留出余地。"
                    f"那人犹疑片刻终究按住了手，{name}{b_slot.calm_ok}，温和的{earned}。"
                ),
                "failure": (
                    f"你好言示意莫动{b_slot.rival_wrist_ref}，那人却疑心你想独得，指尖终究漏出{b_slot.rival_leak}。"
                    f"{name}{b_slot.escape_spoil}，那人这才懊恼收手；{missed}。"
                ),
                "huge-failure": (
                    f"你后退半步劝那人收手，那人非但不信，反而抢先重手扑取。"
                    f"乱雾升腾间{name}{b_slot.heavy_ruin}，那人空手悻悻而立；{missed}。"
                ),
            },
        ),
    }

    return SceneFrame(
        key=m_slot.key,
        moment=m_slot.moment,
        spot=m_slot.spot,
        solo_tag=m_slot.solo_tag,
        pair_tag=m_slot.pair_tag,
        posture=b_slot.posture,
        props=b_slot.props,
        being_parts=b_slot.being_parts,
        aliases=b_slot.aliases,
        air=s1_air,
        entry=s2_entry,
        sighting=s3_sighting,
        probe=probe,
        solo_turn=solo_turn,
        solo_poise=solo_poise,
        rival=RivalScene(
            claim=m_slot.claim,
            press=m_slot.press,
            rival_props=b_slot.rival_props,
            tails=tails,
            turns=turns,
            poises=poises,
        ),
        earned_cue=earned,
        missed_cue=missed,
        stances=stances,
        stable=m_slot.stable,
    )
