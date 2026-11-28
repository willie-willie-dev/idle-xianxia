/**
 * 性格偏移：一次选择拉动某一行的阳或阴。
 *
 * 01-02：阳阴并立，互不改写；程度下限为 0，上限未锁定，所以这里不封顶。
 */

import {
  PERSONALITY_TIER_FACTOR,
  PERSONALITY_TIER_LINES,
  PERSONALITY_WORDS,
} from '../data/balance.ts';
import type { Personality, PersonalityElement, WuXing } from '../types.ts';

/** 历练四档。大成 / 成功偏阳，失手 / 大败偏阴。 */
export type OutcomeTier = 'huge-success' | 'success' | 'failure' | 'huge-failure';

const TIER_LABEL: Record<OutcomeTier, string> = {
  'huge-success': '大成',
  success: '成功',
  failure: '失手',
  'huge-failure': '大败',
};

const ELEMENT_ROW: Record<WuXing, PersonalityElement> = {
  金: 'metal',
  木: 'wood',
  水: 'water',
  火: 'fire',
  土: 'earth',
};

/** 主属性那一行的阳减阴。缺数或不是有限数时按 0。 */
export function personalityLean(personality: Personality, element: WuXing): number {
  const pole = personality[ELEMENT_ROW[element]];
  const yang = typeof pole?.yang === 'number' && Number.isFinite(pole.yang) ? pole.yang : 0;
  const yin = typeof pole?.yin === 'number' && Number.isFinite(pole.yin) ? pole.yin : 0;
  return yang - yin;
}

/** 掷点是 0–99。lean 为正更靠近大成，为负更靠近大败。 */
export function outcomeTier(roll: number, lean: number): OutcomeTier {
  const adjusted = roll - lean;
  if (adjusted < PERSONALITY_TIER_LINES.hugeSuccess) return 'huge-success';
  if (adjusted < PERSONALITY_TIER_LINES.success) return 'success';
  if (adjusted < PERSONALITY_TIER_LINES.failure) return 'failure';
  return 'huge-failure';
}

export function tierFactor(tier: OutcomeTier): number {
  return PERSONALITY_TIER_FACTOR[tier];
}

export function tierLabel(tier: OutcomeTier): string {
  return TIER_LABEL[tier];
}

/** 一次历练的判定过程，给界面把算式摊开。 */
export interface AdventureCheck {
  element: WuXing;
  yangWord: string;
  yinWord: string;
  yang: number;
  yin: number;
  lean: number;
  roll: number;
  adjusted: number;
  tier: OutcomeTier;
  baseGain: number;
  factor: number;
  gain: number;
}

/** 用当前种子的末两位做掷点，不额外消耗种子。 */
export function describeAdventureCheck(
  personality: Personality,
  element: WuXing,
  seed: number,
  baseGain: number,
): AdventureCheck {
  const row = ELEMENT_ROW[element];
  const pole = personality[row];
  const words = PERSONALITY_WORDS[row];
  const yang = typeof pole?.yang === 'number' && Number.isFinite(pole.yang) ? pole.yang : 0;
  const yin = typeof pole?.yin === 'number' && Number.isFinite(pole.yin) ? pole.yin : 0;
  const lean = personalityLean(personality, element);
  const roll = ((Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0) % 100;
  const tier = outcomeTier(roll, lean);
  const factor = PERSONALITY_TIER_FACTOR[tier];
  return {
    element,
    yangWord: words.yang,
    yinWord: words.yin,
    yang,
    yin,
    lean,
    roll,
    adjusted: roll - lean,
    tier,
    baseGain,
    factor,
    gain: baseGain * factor,
  };
}

export type PersonalitySide = 'yang' | 'yin';

/** 返回新对象。增量非有限数时视为 0。结果小于 0 时夹到 0。 */
export function shiftPersonality(
  personality: Personality,
  element: PersonalityElement,
  side: PersonalitySide,
  delta: number,
): Personality {
  const step = typeof delta === 'number' && Number.isFinite(delta) ? delta : 0;
  const current = personality[element][side];
  const next = {
    fire: { ...personality.fire },
    water: { ...personality.water },
    wood: { ...personality.wood },
    metal: { ...personality.metal },
    earth: { ...personality.earth },
  };
  next[element][side] = Math.max(0, current + step);
  return next;
}
