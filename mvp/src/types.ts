/**
 * 《登仙·MVP》全部共享类型。
 *
 * 这一层只有类型，没有任何运行时代码（`export type` 全部被类型擦除）。
 * 灵根与功法结构直接复用 `systems/absorb.ts`，避免两处定义漂移。
 */

import type { ElementRatios, Roots } from './systems/absorb.ts';
import type { QiPool } from './systems/qi.ts';
import type { TimeState } from './time/types.ts';
import type { ResolveResult } from './event/types.ts';
import type { Relation } from './world/relations.ts';

export type { QiPool, Roots, ElementRatios, TimeState };
export type {
  EventOption,
  EventPoolQuery,
  GameEvent,
  PickEventInput,
  PickEventResult,
  PickResult,
  ResolveResult,
} from './event/types.ts';

/** 五行主属性。只做展示，暂不参与计算。 */
export type WuXing = '金' | '木' | '水' | '火' | '土';

/** 性格五行。锚定词只在设计层，不进存档。 */
export type PersonalityElement = 'fire' | 'water' | 'wood' | 'metal' | 'earth';

/** 一行性格：阳与阴并立，都是非负程度。 */
export interface PersonalityPole {
  yang: number;
  yin: number;
}

/**
 * 性格（价值取向）。
 *
 * 火水木金土各有阳、阴，互不顶替。不含灵魂、肉体。
 */
export interface Personality {
  fire: PersonalityPole;
  water: PersonalityPole;
  wood: PersonalityPole;
  metal: PersonalityPole;
  earth: PersonalityPole;
}

/** MVP 三阶境界。 */
export type Realm = '炼气' | '筑基' | '金丹';

/** 境界内的阶位细分：每个境界再分前 / 中 / 后期，共 9 阶。 */
export type RealmStage = '前期' | '中期' | '后期';

/** 功法库 id（`balance.ts` 的 `TECHNIQUE_LIBRARY`）。每境五本，不跨境掉落。 */
export type TechniqueId =
  | 'qingmu'
  | 'yanyang'
  | 'zaiwu'
  | 'ruijin'
  | 'hantan'
  | 'liehuo'
  | 'houtu'
  | 'gengjin'
  | 'xuanshui'
  | 'zhuji-qingdi'
  | 'qingteng'
  | 'jindan-jiuzhuan'
  | 'jindan-kunding'
  | 'jindan-jinque'
  | 'jindan-yuye';

/** 灵根通道名，与 `Roots` 的键一致。 */
export type SpiritRootKey = keyof Roots;

/** 功法属性：五行，以及空、混沌。 */
export type TechniqueElement = keyof Roots | 'void' | 'chaos';

/** 功法：展示名、本行，以及金木水火土五种互不相同的比例。 */
export interface Technique {
  name: string;
  /** 这本功法的本行。只作标记，闭关不另乘。 */
  element?: TechniqueElement | null;
  /** 金木水火土的转化比例。闭关只乘这五个数。 */
  ratios: ElementRatios;
}

/** 功法槽位下标：只有一槽。 */
export type TechniqueSlot = 0;

/** 物品大类：功法或消耗品。 */
export type ItemKind = 'technique' | 'consumable';

/**
 * 背包里的功法实例。
 *
 * `uid` 是实例 id（同一种功法只保留一条，`techniqueId` 才是去重键）；
 * `fromEventId` 记录来源，迁移来的老存档记为 `'migrated'`。
 */
export interface TechniqueItem {
  uid: string;
  kind: 'technique';
  /** 指向 `TECHNIQUE_LIBRARY` 的 id。 */
  techniqueId: string;
  /** 来源事件 id；迁移补进来的用 `'migrated'`。 */
  fromEventId: string;
  obtainedAt: number;
}

/** 背包里的消耗品堆叠。`itemId` 指向 `CONSUMABLE_LIBRARY`。 */
export interface ConsumableItem {
  uid: string;
  kind: 'consumable';
  /** 指向 `CONSUMABLE_LIBRARY` 的 id。 */
  itemId: string;
  count: number;
  /** 来源事件 id；迁移补进来的用 `'migrated'`。 */
  fromEventId: string;
  obtainedAt: number;
}

/** 背包里的一条物品：功法或消耗品。 */
export type InventoryItem = TechniqueItem | ConsumableItem;

/** 事件进度：已完成的 id 与累计次数。 */
export interface EventState {
  doneIds: string[];
  count: number;
}

/** 建号选定的性别。 */
export type Gender = 'male' | 'female';

/** 同世修士的一条修行记录。跟主角的修行日志一样，按天往后追加。 */
export interface NpcHistoryEntry {
  day: number;
  text: string;
}

/**
 * 一名角色自己世界里的同世修士。
 *
 * 没有单独的钟。日子以所属角色的 `time` 为准，大家在同一次推进里一起走。
 */
export interface WorldNpc {
  id: string;
  name: string;
  realm: Realm;
  stage: RealmStage;
  cultivation: number;
  spiritRoots: Roots;
  personality: Personality;
  /** 七种灵气。历练进这里，再化成修为。 */
  qi?: QiPool;
  /** 当前功法。开局没有。 */
  techniqueId?: string | null;
  /** 每个世界日自行增加的修为。主角的主动结算不走这个倍率。 */
  pace: number;
  history: NpcHistoryEntry[];
  /** 同世历练用的种子。缺省时按 id 补。 */
  rngSeed?: number;
  /** 已经走过的一次性奇遇。 */
  doneIds?: string[];
  /** 日常上次完成的世界日。 */
  dailyDone?: Record<string, number>;
  stamina?: number;
  staminaMax?: number;
  plotFlags?: string[];
  inventory?: InventoryItem[];
  /** 头像套装。固定池子里的人记成 npc-名字键，图还没生成时界面用姓名首字。 */
  avatarSet?: string;
}

/** 存档里的完整角色。 */
export interface MvpCharacter {
  id: string;
  name: string;
  /** 男性 / 女性。建号时选定。 */
  gender: Gender;
  /** 入道时的年龄，单位：岁。 */
  age: number;
  spiritRoots: Roots;
  /** 七种灵气。和修为分开存。 */
  qi: QiPool;
  element: WuXing;
  realm: Realm;
  /** 境界内阶位（前期 / 中期 / 后期）。 */
  stage: RealmStage;
  cultivation: number;
  cultivationMax: number;
  nextThreshold: number;
  /** 功法槽，长度恒为 1；元素是功法 id，空槽为 null。 */
  techniques: (string | null)[];
  /** 当前生效槽位：只有 0。吸收用 `techniques[0]`。 */
  activeSlot: TechniqueSlot;
  /** 背包：功法只能通过历练事件获得，装备到槽位后才生效。 */
  inventory: InventoryItem[];
  /** 当前剩余寿元，单位：年。 */
  lifespan: number;
  /** 性格阴阳。开局参照五行灵根，之后独立演化。 */
  personality: Personality;
  stamina: number;
  staminaMax: number;
  eventState: EventState;
  /** 每个日常事件上次完成时的天数。 */
  dailyDone?: Record<string, number>;
  /** 剧情标记（R3 的第二类回报），去重累积，写入存档。 */
  plotFlags: string[];
  /** 时间状态（v0.2：day 为最小单位）。这也是该角色世界的唯一时钟。 */
  time: TimeState;
  /** 跟着这个存档走的五名同世修士。名字来自世界池，进度仍只属于这个存档。 */
  npcs: WorldNpc[];
  /**
   * 这个存档里的人和人。没有的一对就是互不认识。
   * 主角的键是 `self`，同世的键是头像套装名去掉 `npc-`。
   */
  relations?: Relation[];
  rngSeed: number;
  /** 头像套装目录名。图片在 assets/avatars，这里只记名字。 */
  avatarSet?: string;
  saveVersion: 1;
  createdAt: number;
  updatedAt: number;
}

/** 列表页只读字段，避免拉全量存档。 */
export interface CharacterSummary {
  id: string;
  name: string;
  realm: Realm;
  stage: RealmStage;
  cultivation: number;
  stamina: number;
  staminaMax: number;
  day: number;
  createdAt: number;
}

/** 建号入参：除名字外全部可缺省。 */
export interface CreateCharacterInput {
  name: string;
  /** 缺省男性。 */
  gender?: Gender;
  /** 缺省 18 岁。 */
  age?: number;
  spiritRoots?: Roots;
  element?: WuXing;
  /** 功法槽 id；缺省取 `balance.START_SLOTS`（一个空槽）。 */
  techniques?: (string | null)[];
  /** 剩余寿元（年）；缺省取 `balance.INITIAL_LIFESPAN`。 */
  lifespan?: number;
  /** 性格；缺省由五行灵根生成阳面，阴面为 0。 */
  personality?: Personality;
  /** 头像套装名。缺省不绑定。 */
  avatarSet?: string;
}

/** 突破入参（纯函数）。 */
export interface BreakthroughInput {
  cultivation: number;
  nextThreshold: number;
  realm: Realm;
  stage: RealmStage;
  /** 本次突破成功率，取值 0~1。 */
  successRate: number;
}

export interface BreakthroughResult {
  success: boolean;
  realm: Realm;
  stage: RealmStage;
  cultivation: number;
  cultivationMax: number;
  nextThreshold: number;
  /** 失败扣除的修为量，成功时为 0。 */
  lost: number;
  /** 推进后的种子（线性同余），必须存回角色。 */
  nextSeed: number;
}

/** 事件结算回报（旧名字，等同 `event/types.ts` 的 `ResolveResult`）。 */
export type OptionOutcome = ResolveResult;
