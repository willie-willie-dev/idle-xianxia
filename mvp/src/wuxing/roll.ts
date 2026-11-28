/**
 * 五行抽取。金木水火土分完 100，别的模块只要调用 rollWuxing。
 */

import type { Roots } from '../types.ts';

export const WUXING_KEYS = ['metal', 'wood', 'water', 'fire', 'earth'] as const;
export type WuxingKey = (typeof WUXING_KEYS)[number];

export interface WuxingRollSpec {
  /** 五行合计。 */
  budget: number;
  minEach: number;
}

/** 五行共 100。单行最低 0，最高 100，可以掷出一根独大。 */
export const WUXING_MAX_EACH = 100;

export const DEFAULT_WUXING_SPEC: WuxingRollSpec = {
  budget: 100,
  minEach: 0,
};

export function rollWuxing(
  random: () => number = Math.random,
  spec: WuxingRollSpec = DEFAULT_WUXING_SPEC,
): Roots {
  const floor = Math.max(0, spec.minEach);
  const reserved = floor * WUXING_KEYS.length;
  if (spec.budget < reserved) throw new Error('五行预算不够分给每一行');
  const primary = Math.min(WUXING_KEYS.length - 1, Math.floor(random() * WUXING_KEYS.length));
  const room = spec.budget - reserved;
  const biased = 1 - random() * random();
  const primaryExtra = Math.min(WUXING_MAX_EACH - floor, Math.floor(biased * (room + 1)));
  const rest = room - primaryExtra;
  const others = WUXING_KEYS.map((_, index) => index).filter((index) => index !== primary);
  const weights = others.map(() => random());
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const parts = weights.map((weight) => Math.floor((weight / weightSum) * rest));
  const used = parts.reduce((sum, part) => sum + part, 0);
  if (parts.length > 0) parts[parts.length - 1] += rest - used;
  const roots: Roots = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };
  WUXING_KEYS.forEach((key, index) => {
    roots[key] = floor;
  });
  roots[WUXING_KEYS[primary]] += primaryExtra;
  others.forEach((index, offset) => {
    const key = WUXING_KEYS[index];
    const roomLeft = WUXING_MAX_EACH - roots[key];
    roots[key] += Math.min(roomLeft, parts[offset] ?? 0);
  });
  const drift = spec.budget - WUXING_KEYS.reduce((sum, key) => sum + roots[key], 0);
  const sink = WUXING_KEYS[primary];
  roots[sink] = Math.min(WUXING_MAX_EACH, roots[sink] + drift);
  return roots;
}
