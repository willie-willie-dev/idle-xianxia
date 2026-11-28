/**
 * 《登仙·MVP》全部数值常量。
 *
 * 铁律：`systems/` 里不许出现硬编码数字，所有可调数值都从这里取。
 * 与 `design-docs/` 的冲突只在核对时改这一个文件。
 */

import type {
  InventoryItem,
  Realm,
  RealmStage,
  Personality,
  PersonalityElement,
  Roots,
  ElementRatios,
  Technique,
  TechniqueId,
  TechniqueSlot,
  WuXing,
} from '../types.ts';

/** 境界顺序（低 → 高）。 */
export const REALMS: readonly Realm[] = ['炼气', '筑基', '金丹'];

/** 境界内阶位顺序（低 → 高）。 */
export const REALM_STAGES: readonly RealmStage[] = ['前期', '中期', '后期'];

/** 一阶的定义：所属境界 + 阶位名 + 进入本阶所需修为。 */
export interface StageDef {
  realm: Realm;
  stage: RealmStage;
  /** 进入本阶所需的修为阈值；0 为初始阶。 */
  threshold: number;
}

/**
 * 9 阶阶位表，索引即阶位（0 → 8）。
 *
 * 阈值即「进入本阶所需修为」；本阶上限 = 下一阶阈值 × CULTIVATION_MAX_FACTOR，
 * 顶阶（金丹·后期）回落到自身阈值 × 系数。
 */
export const STAGE_TABLE: readonly StageDef[] = [
  { realm: '炼气', stage: '前期', threshold: 0 },
  { realm: '炼气', stage: '中期', threshold: 100 },
  { realm: '炼气', stage: '后期', threshold: 240 },
  { realm: '筑基', stage: '前期', threshold: 430 },
  { realm: '筑基', stage: '中期', threshold: 700 },
  { realm: '筑基', stage: '后期', threshold: 1080 },
  { realm: '金丹', stage: '前期', threshold: 1600 },
  { realm: '金丹', stage: '中期', threshold: 2300 },
  { realm: '金丹', stage: '后期', threshold: 3200 },
];

/** 阶位总数（9）。 */
export const STAGE_COUNT = STAGE_TABLE.length;

/** 修为上限 = 下一阈值 × 本系数。 */
export const CULTIVATION_MAX_FACTOR = 4;

/** 突破失败损耗比例（10–30% 区间取中点，见 R4）。 */
export const FAIL_LOSS_RATE = 0.2;

/** 无破境丹时的基础突破成功率。 */
export const BREAKTHROUGH_SUCCESS_RATE = 0.8;

/** 使用破境丹后的突破成功率。 */
export const POJING_SUCCESS_RATE = 1;

/** 同一日常事件再次出现前的冷却天数。 */
export const DAILY_COOLDOWN_DAYS = 3;

/** 灵根合计目标值。 */
export const ROOTS_SUM_TARGET = 100;

/** 灵根合计允许误差（±0.01）。 */
export const ROOTS_SUM_TOLERANCE = 0.01;

/** 默认灵根：金木水火土各 20，合计 100。 */
export const DEFAULT_ROOTS: Roots = {
  metal: 20,
  wood: 20,
  water: 20,
  fire: 20,
  earth: 20,
};

/** 功法库的一条：id、展示名、所属境界、本行、五种比例。 */
export interface TechniqueDef extends Technique {
  id: TechniqueId;
  realm: Realm;
  element: keyof Roots;
  ratios: ElementRatios;
}

function ratios(
  metal: number,
  wood: number,
  water: number,
  fire: number,
  earth: number,
): ElementRatios {
  return { metal, wood, water, fire, earth };
}

function techniqueBook(
  id: TechniqueId,
  name: string,
  realm: Realm,
  element: keyof Roots,
  bookRatios: ElementRatios,
): TechniqueDef {
  const values = [
    bookRatios.metal,
    bookRatios.wood,
    bookRatios.water,
    bookRatios.fire,
    bookRatios.earth,
  ];
  if (new Set(values).size !== values.length) {
    throw new Error(`${name} 的五种比例必须各不相同`);
  }
  return { id, name, realm, element, ratios: bookRatios };
}

/**
 * 功法库。每境五本，金木水火土各一本，三境的书不重复。
 * 闭关只乘这五种比例。历练掉落只从事件本境的五本里抽。
 */
export const TECHNIQUE_LIBRARY: readonly TechniqueDef[] = [
  techniqueBook('qingmu', '青岚引息', '炼气', 'wood', ratios(0.05, 1, 0.4, 0.25, 0.1)),
  techniqueBook('yanyang', '流光淬脉', '炼气', 'fire', ratios(0.25, 0.18, 0.07, 1, 0.4)),
  techniqueBook('zaiwu', '坤元守一', '炼气', 'earth', ratios(0.16, 0.09, 0.21, 0.33, 0.9)),
  techniqueBook('ruijin', '太白敛锋', '炼气', 'metal', ratios(0.8, 0.18, 0.06, 0.28, 0.14)),
  techniqueBook('hantan', '玄泉照影', '炼气', 'water', ratios(0.22, 0.11, 0.85, 0.03, 0.27)),
  techniqueBook('liehuo', '离明铸骨', '筑基', 'fire', ratios(0.1, 0.2, 0.05, 1, 0.35)),
  techniqueBook('houtu', '紫府镇岳', '筑基', 'earth', ratios(0.15, 0.05, 0.2, 0.3, 1)),
  techniqueBook('gengjin', '白虹贯岳', '筑基', 'metal', ratios(1, 0.05, 0.12, 0.08, 0.4)),
  techniqueBook('xuanshui', '玄冥沉渊', '筑基', 'water', ratios(0.2, 0.15, 1, 0.05, 0.45)),
  techniqueBook('zhuji-qingdi', '青帝结庐', '筑基', 'wood', ratios(0.12, 0.92, 0.28, 0.07, 0.41)),
  techniqueBook('qingteng', '青华化丹', '金丹', 'wood', ratios(0.04, 0.7, 0.32, 0.16, 0.09)),
  techniqueBook('jindan-jiuzhuan', '九转真焰', '金丹', 'fire', ratios(0.08, 0.19, 0.04, 1, 0.36)),
  techniqueBook('jindan-kunding', '坤鼎承天', '金丹', 'earth', ratios(0.27, 0.08, 0.18, 0.42, 0.88)),
  techniqueBook('jindan-jinque', '金阙不夜', '金丹', 'metal', ratios(0.93, 0.14, 0.21, 0.05, 0.37)),
  techniqueBook('jindan-yuye', '玉液还丹', '金丹', 'water', ratios(0.11, 0.23, 0.95, 0.06, 0.31)),
];

/** 这一境的五本功法，顺序稳定。 */
export function techniquesOfRealm(realm: Realm): readonly TechniqueDef[] {
  return TECHNIQUE_LIBRARY.filter((def) => def.realm === realm);
}

/**
 * 灵根品级：看有几行大于 0。
 * 天灵根 1.5、双灵根 1.2、中根 1、四灵根 0.8、杂灵根 0.6。
 */
export const ROOT_GRADES: readonly { count: number; name: string; efficiency: number }[] = [
  { count: 1, name: '天灵根', efficiency: 1.5 },
  { count: 2, name: '双灵根', efficiency: 1.2 },
  { count: 3, name: '中根', efficiency: 1 },
  { count: 4, name: '四灵根', efficiency: 0.8 },
  { count: 5, name: '杂灵根', efficiency: 0.6 },
];

/** 混沌灵气化修为的倍率。五行本行是 1，混沌是 5%，空是 0。 */
export const CHAOS_CONVERT_RATE = 0.05;

/** 灵地主属性一次吐出的灵气。 */
export const LAND_DOMINANT_QI = 24;

/** 其余六种灵气各自在 0 到这个数之间（不含上界）。 */
export const LAND_MINOR_QI = 3;

/** 按非零灵根行数取品级。一行都没有时效率为 0。 */
export function rootGrade(roots: Roots): { name: string; efficiency: number; count: number } {
  const count = (['metal', 'wood', 'water', 'fire', 'earth'] as const).filter(
    (key) => roots[key] > 0,
  ).length;
  const hit = ROOT_GRADES.find((grade) => grade.count === count);
  if (hit === undefined) return { name: '无根', efficiency: 0, count: 0 };
  return { name: hit.name, efficiency: hit.efficiency, count };
}

/** 功法槽位数：只有 1 槽。 */
export const TECHNIQUE_SLOT_COUNT = 1;

/** 起始背包：没有任何功法，功法只能从历练事件里掉。 */
export const START_INVENTORY: readonly InventoryItem[] = [];

/** 起始功法槽：空（`null` 表示空槽）。 */
export const START_SLOTS: readonly (TechniqueId | null)[] = [null];

/** 炼气木行功法。旧档里的「青木诀」仍对到这一本。 */
export const BOOTSTRAP_TECHNIQUE_ID: TechniqueId = 'qingmu';

/** 改名之前的展示名，读旧档时仍能对上 id。 */
export const LEGACY_TECHNIQUE_NAMES: Readonly<Record<string, TechniqueId>> = {
  青木诀: 'qingmu',
  炎阳诀: 'yanyang',
  载物诀: 'zaiwu',
  锐金诀: 'ruijin',
  寒潭诀: 'hantan',
  烈火诀: 'liehuo',
  厚土诀: 'houtu',
  庚金诀: 'gengjin',
  玄水诀: 'xuanshui',
  青藤诀: 'qingteng',
};

/** 消耗品效果：回体力、加修为、或破境（只能在突破时消耗）。 */
export interface ConsumableDef {
  id: string;
  name: string;
  kind: 'stamina' | 'cultivation' | 'breakthrough';
  amount: number;
}

/** 破境丹物品 id。不能手动使用，突破时自动消耗。 */
export const POJING_ITEM_ID = 'pojing-dan';

/** 消耗品库。破境丹 `amount` 为 0，`kind` 保持 `"breakthrough"`。 */
export const CONSUMABLE_LIBRARY: readonly ConsumableDef[] = [
  { id: 'huiqi-dan', name: '回气丹', kind: 'stamina', amount: 30 },
  { id: 'zhixue-cao', name: '止血草', kind: 'stamina', amount: 15 },
  { id: 'juyuan-dan', name: '聚元丹', kind: 'cultivation', amount: 40 },
  { id: 'pojing-dan', name: '破境丹', kind: 'breakthrough', amount: 0 },
];

/** 按 id 取消耗品；未知 id 返回 null。 */
export function findConsumable(id: string): ConsumableDef | null {
  return CONSUMABLE_LIBRARY.find((def) => def.id === id) ?? null;
}

/** 按 id 取功法；未知 id 返回 null。 */
export function findTechnique(id: string): TechniqueDef | null {
  return TECHNIQUE_LIBRARY.find((def) => def.id === id) ?? null;
}

/** 按 id 取功法；未知 id 直接抛错（app 层与 UI 用）。 */
export function techniqueById(id: string): TechniqueDef {
  const hit = findTechnique(id);
  if (hit === null) throw new Error(`未知功法：${id}`);
  return hit;
}

/** 技法副本：名字、本行和五种比例一起带走。 */
export function toTechnique(def: Technique): Technique {
  return {
    name: def.name,
    element: def.element,
    ratios: { ...def.ratios },
  };
}

/** 炼气木行功法的数值副本（纯函数测试用，不是角色的初始装备）。 */
export const START_TECHNIQUE: Technique = toTechnique(techniqueById('qingmu'));

/** 校验槽位下标：必须是 0，否则抛错。 */
export function assertTechniqueSlot(slot: number): asserts slot is TechniqueSlot {
  if (slot !== 0) {
    throw new RangeError(`功法槽位必须是 0，当前 ${String(slot)}`);
  }
}

/** 五行展示顺序（主属性推导用，先到先得）。 */
export const ELEMENT_ORDER: readonly WuXing[] = ['金', '木', '水', '火', '土'];

/** 灵根平手时的默认主属性。 */
export const DEFAULT_ELEMENT: WuXing = '木';

/** 初始天数。 */
export const INITIAL_DAY = 1;

/**
 * 各动作消耗的天数（v0.2：天为最小单位）。
 * 事件可通过 `GameEvent.days` 覆盖，取 2~7 天。
 */
export const ACTION_DAYS = {
  absorb: 1,
  event: 1,
  breakthrough: 0,
} as const;

/** 体力上限与开局体力。 */
export const STAMINA_MAX = 100;
export const STAMINA_INITIAL = 100;

/** 吸收一次消耗的体力。 */
export const ABSORB_STAMINA_COST = 5;

/** 调息：回复体力与占用天数。 */
export const REST_STAMINA_GAIN = 40;
export const REST_DAYS = 1;

/**
 * 开局剩余寿元（年）。
 *
 * 设计文档把消耗和延寿标成待定，这里取凡人一生的整数年，作为炼气开局的缺省。
 */
export const INITIAL_LIFESPAN = 100;

/** 性格五行顺序，与 01-02 总表一致：火、水、木、金、土。 */
export const PERSONALITY_ELEMENTS: readonly PersonalityElement[] = [
  'fire',
  'water',
  'wood',
  'metal',
  'earth',
];

/**
 * 性格词表（01-02 v1.0 锁定）。只作对照，不写入存档。
 * 阳与阴并立，不是二选一。
 */
/**
 * 历练成败：用「掷点 − (阳 − 阴)」对照这三道线。
 *
 * 小于 15 大成，小于 45 成功，小于 75 失手，其余大败。
 * 阳高把掷点往下拉，阴高把掷点往上推。
 */
export const PERSONALITY_TIER_LINES = {
  hugeSuccess: 15,
  success: 45,
  failure: 75,
} as const;

/** 四档对选项修为的倍数。掉落不在这里改。 */
export const PERSONALITY_TIER_FACTOR = {
  'huge-success': 2,
  success: 1,
  failure: 0.5,
  'huge-failure': 0.25,
} as const;

export const PERSONALITY_WORDS: Record<
  PersonalityElement,
  { yang: string; yin: string }
> = {
  fire: { yang: '热血', yin: '贪婪' },
  water: { yang: '包容', yin: '沉溺' },
  wood: { yang: '传承', yin: '侵夺' },
  metal: { yang: '守正', yin: '冷酷' },
  earth: { yang: '厚德', yin: '吝啬' },
};

/**
 * 性格初貌：阳面取对应五行灵根，阴面为 0。
 *
 * 01-02 允许开局参照灵根，成形后不再跟灵根走。
 */
export function personalityFromRoots(roots: Roots): Personality {
  const personality = {} as Personality;
  for (const element of PERSONALITY_ELEMENTS) {
    const source = roots[element];
    const yang =
      typeof source === 'number' && Number.isFinite(source) ? Math.max(0, source) : 0;
    personality[element] = { yang, yin: yang };
  }
  return personality;
}

/** 性格十个数都必须是非负有限数，缺行直接拒绝。 */
export function assertPersonalityValid(personality: Personality): void {
  for (const element of PERSONALITY_ELEMENTS) {
    const pole = personality?.[element];
    if (pole === undefined || pole === null) {
      throw new Error(`性格缺少${element}`);
    }
    for (const side of ['yang', 'yin'] as const) {
      const value = pole[side];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new Error(`性格 ${element}.${side} 必须是非负有限数，当前 ${String(value)}`);
      }
    }
  }
}

/** 初始修为。 */
export const INITIAL_CULTIVATION = 0;

/** 初始境界。 */
export const INITIAL_REALM: Realm = '炼气';

/** 初始阶位。 */
export const INITIAL_STAGE: RealmStage = '前期';

/** 角色最小的修为增量：事件选项没写修为时的兜底，保证不空结算。 */
export const DEFAULT_EVENT_GAIN = 5;

/** 线性同余随机数：seed = (seed × A + C) >>> 0。 */
export const RNG_MULTIPLIER = 1664525;
export const RNG_INCREMENT = 1013904223;
export const RNG_MODULUS = 4294967296;

/** 下一境界；金丹已是顶阶，返回 null。 */
export function nextRealm(realm: Realm): Realm | null {
  const index = REALMS.indexOf(realm);
  if (index < 0 || index >= REALMS.length - 1) return null;
  return REALMS[index + 1];
}

/** 阶位下标；未知组合抛错。 */
export function stageIndexOf(realm: Realm, stage: RealmStage): number {
  const index = STAGE_TABLE.findIndex(
    (entry) => entry.realm === realm && entry.stage === stage,
  );
  if (index < 0) throw new Error(`未知阶位：${realm}·${stage}`);
  return index;
}

/** 按阶位下标取定义；越界抛错。 */
export function stageAt(index: number): StageDef {
  const entry = STAGE_TABLE[index];
  if (entry === undefined) throw new RangeError(`阶位下标越界：${index}`);
  return entry;
}

/**
 * 下一阶（前期 → 中期 → 后期 → 下一境界·前期）。
 * 顶阶（金丹·后期）返回 null。
 */
export function nextStageOf(realm: Realm, stage: RealmStage): StageDef | null {
  const index = stageIndexOf(realm, stage);
  const next = STAGE_TABLE[index + 1];
  return next === undefined ? null : next;
}

/** 进入下一阶所需修为 = 下一阶阈值；顶阶回落到自身阈值。 */
export function nextThresholdOf(realm: Realm, stage: RealmStage): number {
  const next = nextStageOf(realm, stage);
  return next === null ? stageAt(stageIndexOf(realm, stage)).threshold : next.threshold;
}

/** 当前阶位的修为上限 = 下一阶阈值 × 4；顶阶用自身阈值 × 4。 */
export function cultivationMaxOf(realm: Realm, stage: RealmStage): number {
  return nextThresholdOf(realm, stage) * CULTIVATION_MAX_FACTOR;
}

/** 统一展示文案：`炼气·中期`。 */
export function stageLabel(realm: Realm, stage: RealmStage): string {
  return `${realm}·${stage}`;
}

/**
 * 各境界的起始阈值（炼气 0 / 筑基 430 / 金丹 1600）。
 * 从阶位表派生，避免两处手写漂移；迁移与摘要用。
 */
export const REALM_THRESHOLDS: Record<Realm, number> = Object.fromEntries(
  REALMS.map((realm) => [realm, stageAt(stageIndexOf(realm, '前期')).threshold]),
) as Record<Realm, number>;

/** 炼气·前期的突破阈值（100）。 */
export const INITIAL_NEXT_THRESHOLD = nextThresholdOf(INITIAL_REALM, INITIAL_STAGE);

/** 炼气·前期的修为上限（400）：到 100 就能突破，但可以继续攒到 400。 */
export const INITIAL_CULTIVATION_MAX = cultivationMaxOf(INITIAL_REALM, INITIAL_STAGE);
