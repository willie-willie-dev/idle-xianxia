/**
 * 事件系统的全部类型。
 *
 * 这一层只有类型，没有运行时代码。事件数据仍在 `data/events.ts`，
 * 由 `event/pool.ts` 建索引；`types.ts` 再从这里转出，避免两处定义漂移。
 */

import type { AdventureCheck, OutcomeTier } from '../systems/personality.ts';
import type { Personality, PersonalityElement, Realm, RealmStage, WuXing } from '../types.ts';
import type { MeetingKind } from '../world/relations.ts';

/** 主角出演的一段：先做，再说。 */
export interface EventBeat {
  action: string;
  lines: { speaker: string; text: string }[];
}

/** 审阅页的一句。phase 为 story 的句子在选项出现前按顺序念完。 */
export interface EventSlot {
  label: string;
  text: string;
  phase?: 'story' | 'result';
}

/** 这条事件拼句时用到的目录接口。人名不写进句子，人物只记目录里的哪一行。 */
export interface EventInputs {
  place: string;
  spot: string;
  item: string;
  itemKey: string;
  technique: string;
  person?: string | null;
  meeting?: string | null;
  ownWord?: string | null;
  relation?: string | null;
}

/** 性格选定之后，某一档的结果。 */
export interface EventTierResult {
  text: string;
  cultivationFactor: number;
  cultivationGain: number;
}

/** 一种性格应对。事件只列出这场冲突真正会拆开的几面。 */
export interface EventResponse {
  element: PersonalityElement;
  side: 'yang' | 'yin';
  word: string;
  text: string;
  results: Record<OutcomeTier, EventTierResult>;
}

/** 事件的一个选项：给修为、给剧情标记、掉功法，至少给一样。 */
export interface EventOption {
  text: string;
  /** 选项被选中后的结果交代。 */
  outcome: string;
  cultivationGain?: number;
  plotFlag?: string;
  /**
   * 选项级功法掉落（`TECHNIQUE_LIBRARY` 的 id）。
   * 掉落进背包，需要玩家自己装备才生效；同一功法只保留一本。
   */
  grants?: string[];
  /** 选择后扣体力。 */
  staminaCost?: number;
  /** 消耗品 id，来自 `CONSUMABLE_LIBRARY`。 */
  itemGrants?: string[];
  /**
   * 十种性格各自的说法。缺了就按这个选项的做法现写一句。
   */
  personalityText?: Partial<
    Record<'fire' | 'water' | 'wood' | 'metal' | 'earth', { yang?: string; yin?: string }>
  >;
  /**
   * 检定成功、失败各一句。大成和成功共用成功句，失手和大败共用失败句。
   * 档名仍写在括弧里，用来区分同一侧的两档。
   */
  checkText?: { success?: string; failure?: string };
}

/**
 * 事件类别。内置 `story`（一次性）和 `daily`（按冷却复用）。
 * 新类型是任意字符串，规则在 `event/registry.ts` 注册，不写死在抽取里。
 */
export type EventKind = string;

/** 入场门槛。不写则谁都能抽。写了就必须达到这一侧的程度。 */
export interface PersonalityGate {
  element: 'fire' | 'water' | 'wood' | 'metal' | 'earth';
  side: 'yang' | 'yin';
  min: number;
}

/** 事件回报的灵气。与灵气池的七种一致。 */
export type EventQi = 'metal' | 'wood' | 'water' | 'fire' | 'earth' | 'void' | 'chaos';

/** 事件能在哪块灵地出现，以及这一对给出的灵气。 */
export interface EventSite {
  land: string;
  qi: EventQi;
}

/** 一条事件。 */
export interface GameEvent {
  id: string;
  /** story = 奇遇（一次性）；daily = 日常（可复用）。 */
  kind: EventKind;
  realm: Realm;
  /** 境界内阶位：前期 / 中期 / 后期。 */
  stage: RealmStage;
  title: string;
  /** 背景。和 `background` 相同，留给只读正文的旧路径。 */
  text: string;
  /** 背景描述：地点、人物、这份东西为什么不够分。有 slots 时，这是 story 槽拼起来的同一段。 */
  background?: string;
  /** 地点、物品、功法、人物。句子从这些接口拼出来。 */
  inputs?: EventInputs;
  /** 按审阅页顺序排好的句子。 */
  slots?: readonly EventSlot[];
  /** 主角出演。三到五段行动和对白。双人事件这是生人那一版。 */
  performance?: readonly EventBeat[];
  /**
   * 双人背景里，灵气来路写完、手抬到一半之后，按关系接上的那一句。
   * `lead` 是两人开口之前的共同半段。
   */
  lead?: string;
  meetings?: Partial<
    Record<MeetingKind, { tail: string; performance: readonly EventBeat[]; slots?: readonly EventSlot[] }>
  >;
  /** 性格应对。选定一行之后，再用那一行做四档检定。 */
  responses?: readonly EventResponse[];
  /** 成功档的修为基数。四档是基数乘 2、1、0.5、0.25。 */
  baseGain?: number;
  /**
   * 这条历练把人送到的灵地，取值是七块地的名字：金脉、青林、灵泉、火山、厚土、空寂、混沌。
   * 收入的灵气种类由这块地的主灵气决定，不由界面选择。
   */
  location?: string;
  /** 由 location 展开的灵地 id 与灵气。抽取不读它。 */
  sites?: readonly EventSite[];
  /** 性格门槛。分层阴面事件用 side: yin。 */
  gate?: PersonalityGate;
  /**
   * 场上对你开口的那个人。正文只写 slot。
   * 名字不是事件的一部分，展示时才用当前出场的人换上。
   * 单人事件不写这一栏。
   */
  npc?: {
    slot: string;
    claim: string;
    press: string;
  };
  /**
   * 双人座位。抽到只表示这一次选择坐双人。
   * 同境界、同阶位的同世这一拍也坐了双人，才再抽一条双人事件一起演。
   * 对不上就作废，改抽单人。
   */
  together?: boolean;
  /**
   * 这次历练占几周。只允许 1、2、3。没写时由 id 稳定地落进这三档。
   * 结算只推进这一条自己的周数，主角和同世用同一只钟一起走。
   */
  weeks?: number;
  options: EventOption[];
}

/** 抽事件查询：按境界 + 已完成的 id 过滤。 */
export interface EventPoolQuery {
  realm: Realm;
  doneIds?: readonly string[];
}

/** 抽事件入参。 */
export interface PickEventInput extends EventPoolQuery {
  seed: number;
}

/** 抽事件结果；`nextSeed` 必须存回角色。 */
export interface PickResult {
  event: GameEvent | null;
  nextSeed: number;
}

/** 兼容旧名字：`PickEventResult` 与 `PickResult` 同构。 */
export type PickEventResult = PickResult;

/**
 * 结算一次选项的回报（应用层称作 `OptionOutcome`）。
 *
 * `cultivation` 是结算后的修为；`cultivationGain` 是本次增量；
 * `grants` 是选项掉落的功法 id（是否重复由应用层用背包判断）。
 * `staminaCost` 是本次扣除的体力，未写则为 0；
 * `itemGrants` 是选项给予的消耗品 id，未写则为空数组。
 * `optionText` 是被选中的选项原文；`outcome` 是选完后的结果交代。
 */
export interface ResolveResult {
  cultivation: number;
  cultivationGain: number;
  plotFlags: string[];
  grants: string[];
  staminaCost: number;
  itemGrants: string[];
  nextSeed: number;
  optionText: string;
  /** 性格选定的那一面。没带性格、或事件没有性格应对时不写。 */
  stance?: string;
  /** 选项被选中后的结果交代。 */
  outcome: string;
  /** 性格推出来的成败档。没带性格结算时不写。 */
  tier?: OutcomeTier;
  /** 性格和修为的判定过程。没带性格结算时不写。 */
  check?: AdventureCheck;
}
