/**
 * 线性同余随机数（LCG），纯函数、可复现。
 *
 * seed = (seed × RNG_MULTIPLIER + RNG_INCREMENT) >>> 0
 * 每次抽取都返回新的 seed，调用方必须把它存回角色存档。
 */

import { RNG_INCREMENT, RNG_MULTIPLIER, RNG_MODULUS } from '../data/balance.ts';

/** 推进一个种子，得到下一个 uint32。 */
export function nextSeed(seed: number): number {
  const base = Number.isFinite(seed) ? Math.trunc(seed) : 0;
  return (base * RNG_MULTIPLIER + RNG_INCREMENT) >>> 0;
}

/** 把 uint32 种子映射到 [0, 1)。 */
export function seedToUnit(seed: number): number {
  return seed / RNG_MODULUS;
}

/**
 * 从种子里取一个 [0, length) 的下标，池为空时返回 0。
 * 先打散再取余。推进公式的乘数能被 5 整除，短池子如果直接取余，不同种子会落在同一条。
 */
export function seedToIndex(seed: number, length: number): number {
  if (length <= 0) return 0;
  const value = seed >>> 0;
  const mixed = Math.imul(value ^ (value >>> 16), 0x45d9f3b) >>> 0;
  return mixed % length;
}
