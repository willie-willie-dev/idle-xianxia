/**
 * 灵气与修为分开。
 *
 * 七种灵气：金木水火土、空、混沌。混沌可以顶任何一行五行，空不行。
 * 五行灵气能化成修为，倍率是装备功法的五种比例。
 * 混沌按 5% 化。空灵气不化成修为。
 * 打坐会把池里的灵气全部清空，包括没化成修为的空。
 * 功法只化灵根大于 0 的那几行。
 * 闭关不再另乘十，也不再看旧的吸收率、转化率备注。
 */

import { CHAOS_CONVERT_RATE, LAND_DOMINANT_QI, LAND_MINOR_QI } from '../data/balance.ts';
import type { Technique } from '../types.ts';
import type { Roots } from './absorb.ts';
import { nextSeed } from './rng.ts';

export const QI_ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth'] as const;

export type QiElement = (typeof QI_ELEMENTS)[number];

export type QiKey = QiElement | 'void' | 'chaos';

export interface QiPool {
  metal: number;
  wood: number;
  water: number;
  fire: number;
  earth: number;
  /** 空灵气。不能化成修为，也不能顶五行。打坐时清掉。 */
  void: number;
  /** 混沌灵气。能顶五行，化修为的倍率很低。 */
  chaos: number;
}

export const QI_KEYS: readonly QiKey[] = [...QI_ELEMENTS, 'void', 'chaos'];

/** 角色面板上的一条灵气槽。槽宽跟灵根走，填充是储量相对这个灵根。 */
export interface QiMeterSlot {
  key: QiElement;
  /** 灵根百分比，也是这条槽的储量上限。 */
  cap: number;
  stored: number;
  /** 整行里这条槽占的比例。五种灵根凑成 1。 */
  span: number;
  /** 槽内填色。储量达到灵根百分比就是 1，再多也停在满。 */
  fill: number;
}

/**
 * 五种灵气槽。
 * 槽的宽度按灵根把一整行分成百分之百。
 * 槽里的深色是当前储量占这个灵根百分比的多少。
 * 灵根为 0 的那一行不占槽。空和混沌不进这张图。
 */
export function qiMeterSlots(roots: Roots, qi: QiPool): QiMeterSlot[] {
  const caps = QI_ELEMENTS.map((key) => Math.max(0, roots[key]));
  const total = caps.reduce((sum, cap) => sum + cap, 0);
  if (total <= 0) return [];
  return QI_ELEMENTS.flatMap((key, index) => {
    const cap = caps[index] ?? 0;
    if (cap <= 0) return [];
    const stored = Math.max(0, qi[key]);
    return [{
      key,
      cap,
      stored,
      span: cap / total,
      fill: Math.min(1, stored / cap),
    }];
  });
}

/**
 * 闭关不再另乘这一档。
 * 五行灵气化修为只乘装备功法的五种比例。
 * 常量留着，避免旧调用把「十倍」再乘回去。
 */
export const MEDITATE_EFFICIENCY = 1;

/** 灵气达到这一点，同世修士会选择闭关打坐，而不是再去历练。 */
export const MEDITATE_QI_MIN = 1;

/** 化修为时的消耗顺序。空灵气不在里面。 */
const CONVERT_ORDER: readonly QiKey[] = [...QI_ELEMENTS, 'chaos'];

export function emptyQi(): QiPool {
  return { metal: 0, wood: 0, water: 0, fire: 0, earth: 0, void: 0, chaos: 0 };
}

export function normalizeQi(raw: Partial<QiPool> | undefined): QiPool {
  const next = emptyQi();
  if (raw === undefined || raw === null) return next;
  for (const key of QI_KEYS) {
    const value = raw[key];
    next[key] = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
  }
  return next;
}

export function totalQi(qi: QiPool): number {
  return QI_KEYS.reduce((sum, key) => sum + qi[key], 0);
}

/** 某一行五行能调用的量：本行加上混沌。空灵气不算在内。 */
export function qiForElement(qi: QiPool, element: QiElement): number {
  return qi[element] + qi.chaos;
}

export function addQi(qi: QiPool, key: QiKey, amount: number): QiPool {
  const next = { ...qi };
  if (!Number.isFinite(amount) || amount <= 0) return next;
  next[key] += amount;
  return next;
}

export function mergeQi(left: QiPool, right: QiPool): QiPool {
  const next = emptyQi();
  for (const key of QI_KEYS) next[key] = left[key] + right[key];
  return next;
}

/**
 * 把灵气当作某一行五行来取。先取本行，不够再用混沌。
 * 空灵气不会被拿来顶五行。
 */
export function takeAsElement(
  qi: QiPool,
  element: QiElement,
  amount: number,
): { qi: QiPool; taken: number } {
  const next = { ...qi };
  let need = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const fromElement = Math.min(next[element], need);
  next[element] -= fromElement;
  need -= fromElement;
  const fromChaos = Math.min(next.chaos, need);
  next.chaos -= fromChaos;
  return { qi: next, taken: fromElement + fromChaos };
}

function keyRate(key: QiKey, efficiency: number, roots?: Roots): number {
  if (!(Number.isFinite(efficiency) && efficiency > 0)) return 0;
  if (key === 'void') return 0;
  if (key === 'chaos') return efficiency * CHAOS_CONVERT_RATE;
  if (roots !== undefined && roots[key] <= 0) return 0;
  return efficiency;
}

/** 化掉至多 `amount` 点灵气。空不化。混沌按低倍率。灵根为 0 的那一行留着。 */
export function convertQi(
  qi: QiPool,
  amount: number,
  efficiency: number,
  roots?: Roots,
): { qi: QiPool; cultivationGain: number; spent: number } {
  const next = { ...qi };
  let left = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  let spent = 0;
  let cultivationGain = 0;
  for (const key of CONVERT_ORDER) {
    if (left <= 0) break;
    const rate = keyRate(key, efficiency, roots);
    if (rate <= 0) continue;
    const used = Math.min(next[key], left);
    next[key] -= used;
    left -= used;
    spent += used;
    cultivationGain += used * rate;
  }
  return { qi: next, spent, cultivationGain };
}

export function convertAll(
  qi: QiPool,
  efficiency: number,
  roots?: Roots,
): { qi: QiPool; cultivationGain: number; spent: number } {
  const convertible = QI_KEYS.reduce((sum, key) => {
    if (keyRate(key, 1, roots) <= 0) return sum;
    return sum + qi[key];
  }, 0);
  return convertQi(qi, convertible, efficiency, roots);
}

/** 这一行灵气换成修为的倍率。五行只认功法上的那一格比例。 */
function elementConvertRate(technique: Technique, key: QiKey): number {
  if (key === 'chaos') return CHAOS_CONVERT_RATE;
  if (key === 'void') return 0;
  return technique.ratios[key];
}

/** 单行灵气在闭关时的转化明细。 */
export interface QiConvertLine {
  key: QiKey;
  amount: number;
  rate: number;
  cultivationGain: number;
  reason: 'technique' | 'chaos' | 'void' | 'no-root';
}

/**
 * 拆出池中每种非零灵气在闭关时的消耗与修为贡献，供弹窗展示逐项算式。
 */
export function breakdownHeldQi(
  qi: QiPool,
  roots: Roots,
  technique: Technique,
): QiConvertLine[] {
  const lines: QiConvertLine[] = [];
  for (const key of QI_KEYS) {
    const amount = qi[key];
    if (amount <= 0) continue;
    if (key === 'void') {
      lines.push({ key, amount, rate: 0, cultivationGain: 0, reason: 'void' });
      continue;
    }
    if (key === 'chaos') {
      const rate = CHAOS_CONVERT_RATE;
      lines.push({ key, amount, rate, cultivationGain: amount * rate, reason: 'chaos' });
      continue;
    }
    if (roots[key] <= 0) {
      lines.push({ key, amount, rate: 0, cultivationGain: 0, reason: 'no-root' });
      continue;
    }
    const rate = elementConvertRate(technique, key);
    lines.push({
      key,
      amount,
      rate,
      cultivationGain: amount * rate,
      reason: 'technique',
    });
  }
  return lines;
}

/**
 * 闭关：五行灵气乘装备功法的五种比例换成修为，然后整池清空。
 * 空是 0，混沌按 5%，这两档不写在功法上。
 * 空和灵根为 0 的那一行不加修为，但这次打坐一样清掉。
 */
export function convertHeldQi(
  qi: QiPool,
  roots: Roots,
  technique: Technique,
): { qi: QiPool; cultivationGain: number; spent: number } {
  const next = { ...qi };
  let spent = 0;
  let cultivationGain = 0;
  for (const key of QI_KEYS) {
    const amount = next[key];
    if (amount <= 0) continue;
    next[key] = 0;
    if (key !== 'void' && key !== 'chaos' && roots[key] <= 0) continue;
    const rate = elementConvertRate(technique, key);
    if (rate === 0) continue;
    spent += amount;
    cultivationGain += amount * rate;
  }
  return { qi: next, cultivationGain, spent };
}

/** 这一池里，比例为正、化了会涨修为的灵气。空不算。 */
export function convertibleQi(qi: QiPool, roots: Roots, technique?: Technique | null): number {
  let sum = 0;
  for (const key of QI_KEYS) {
    if (qi[key] <= 0) continue;
    if (key !== 'void' && key !== 'chaos' && roots[key] <= 0) continue;
    if (technique == null) {
      if (key !== 'void') sum += qi[key];
      continue;
    }
    const rate = elementConvertRate(technique, key);
    if (rate > 0) sum += qi[key];
  }
  return sum;
}

/** 灵地吐出主灵气，再按种子给其余六种各一点。 */
export function gatherLandQi(
  dominant: QiKey,
  seed: number,
): { qi: QiPool; nextSeed: number } {
  const qi = emptyQi();
  qi[dominant] = LAND_DOMINANT_QI;
  let cursor = Number.isFinite(seed) ? Math.trunc(seed) : 0;
  for (const key of QI_KEYS) {
    if (key === dominant) continue;
    cursor = nextSeed(cursor);
    qi[key] = cursor % LAND_MINOR_QI;
  }
  return { qi, nextSeed: cursor };
}
