/**
 * 事件结算：把一个选项翻译成修为 / 剧情标记 / 功法掉落 / 新种子。
 *
 * 纯函数，不碰 DOM、存储、时间。
 */

import { DEFAULT_EVENT_GAIN, techniquesOfRealm } from '../data/balance.ts';
import { describeAdventureCheck } from '../systems/personality.ts';
import { variantOutcome } from './copy.ts';
import { pickListedResponse } from './response.ts';
import { nextSeed } from '../systems/rng.ts';
import type { Personality, WuXing } from '../types.ts';
import type { GameEvent, ResolveResult } from './types.ts';

/** 结算所需的角色切片；`MvpCharacter` 可直接传入。 */
export interface ResolveState {
  cultivation: number;
  rngSeed: number;
  /** 带上性格和主属性时，修为按成败四档缩放。 */
  personality?: Personality;
  element?: WuXing;
}

/**
 * 从本境五本里取下标。
 * 种子推进后再打散：直接对 5 取模会恒定抽到同一本。
 */
function realmBookIndex(seed: number, length: number): number {
  if (length <= 0) return 0;
  let x = nextSeed(seed);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x % length;
}

/** 选项里的功法 id 去重整理（忽略非字符串与空串）。 */
function normalizeGrants(grants: readonly string[] | undefined): string[] {
  if (!Array.isArray(grants)) return [];
  return Array.from(
    new Set(
      grants.filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0,
      ),
    ),
  );
}

/**
 * 结算一次选项，产出回报。
 *
 * 保证非空：选项没写（或写了非正数）修为时兜底 `DEFAULT_EVENT_GAIN`，
 * 所以返回的 `cultivationGain` 恒 > 0；`plotFlags` 收集剧情标记，
 * `grants` 收集选项掉落的功法 id。`staminaCost` 取选项体力消耗，
 * 未写则为 0；`itemGrants` 取选项消耗品，未写则为空数组。
 * `optionText` 与 `outcome` 原样带回选项原文和结果交代。
 *
 * 越界选项抛 `RangeError`。
 */
export function applyOption(
  state: ResolveState,
  event: GameEvent,
  optionIndex: number,
): ResolveResult {
  const option = event.options[optionIndex];
  if (option === undefined) {
    throw new RangeError(
      `事件 ${event.id} 没有第 ${optionIndex} 个选项（共 ${event.options.length} 个）`,
    );
  }

  const base = Number.isFinite(state.cultivation)
    ? Math.max(0, state.cultivation)
    : 0;
  const declared =
    typeof option.cultivationGain === 'number' && Number.isFinite(option.cultivationGain)
      ? option.cultivationGain
      : 0;
  const baseGain = declared > 0 ? declared : DEFAULT_EVENT_GAIN;
  const listed = event.responses ?? [];
  const picked =
    state.personality === undefined || listed.length === 0
      ? undefined
      : pickListedResponse(state.personality, listed, option.text);
  const check =
    state.personality === undefined || state.element === undefined
      ? undefined
      : describeAdventureCheck(
          state.personality,
          picked === undefined ? state.element : picked.wuxing,
          state.rngSeed,
          baseGain,
        );
  const gain = check === undefined ? baseGain : check.gain;
  const plotFlags = option.plotFlag === undefined ? [] : [option.plotFlag];
  const marked = normalizeGrants(option.grants);
  const pool = techniquesOfRealm(event.realm);
  const grants = marked.length === 0 || pool.length === 0
    ? []
    : [pool[realmBookIndex(state.rngSeed, pool.length)].id];

  return {
    cultivation: base + gain,
    cultivationGain: gain,
    plotFlags,
    grants,
    staminaCost: option.staminaCost ?? 0,
    itemGrants: option.itemGrants ?? [],
    nextSeed: nextSeed(state.rngSeed),
    optionText: option.text,
    ...(picked === undefined ? {} : { stance: picked.response.word }),
    outcome:
      check === undefined
        ? option.outcome
        : picked === undefined
          ? variantOutcome(option.outcome, check, option)
          : picked.response.results[check.tier].text,
    ...(check === undefined ? {} : { tier: check.tier, check }),
  };
}
