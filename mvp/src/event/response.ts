/**
 * 从事件列出的性格应对里选一行。
 *
 * 阳高于阴走阳面，阴高于阳走阴面。
 * 好几行同时偏开时，取阳减阴绝对值最大的一行。
 * 仍然并列时，按火、水、木、金、土的顺序取第一条。
 * 没有任何一行偏开时，仍按这个顺序取列出的第一条阳面。
 */

import type { Personality, PersonalityElement, WuXing } from '../types.ts';
import type { EventResponse } from './types.ts';

const ORDER: readonly PersonalityElement[] = ['fire', 'water', 'wood', 'metal', 'earth'];

const WUXING: Record<PersonalityElement, WuXing> = {
  fire: '火',
  water: '水',
  wood: '木',
  metal: '金',
  earth: '土',
};

export interface PickedResponse {
  response: EventResponse;
  wuxing: WuXing;
}

function poleOf(
  personality: Personality | undefined,
  element: PersonalityElement,
): { yang: number; yin: number } {
  const pole = personality?.[element];
  const yang = typeof pole?.yang === 'number' && Number.isFinite(pole.yang) ? pole.yang : 0;
  const yin = typeof pole?.yin === 'number' && Number.isFinite(pole.yin) ? pole.yin : 0;
  return { yang, yin };
}

function leanOf(personality: Personality, element: PersonalityElement): number {
  const pole = poleOf(personality, element);
  return pole.yang - pole.yin;
}

/**
 * 给玩家看的两条：主要性格那一行的阳面和阴面。
 *
 * 差的绝对值大的一行优先。差一样时，取这一行里更高的那一极。
 * 仍然一样时，按火、水、木、金、土。
 * 这一行在事件里没有成对的说法，就看下一行。
 */
export function personalityPair(
  personality: Personality | undefined,
  responses: readonly EventResponse[],
): readonly [EventResponse, EventResponse] | undefined {
  const slots = new Map<PersonalityElement, { yang?: EventResponse; yin?: EventResponse }>();
  for (const response of responses) {
    const slot = slots.get(response.element) ?? {};
    slot[response.side] = response;
    slots.set(response.element, slot);
  }
  const pairs = ORDER.flatMap((element) => {
    const slot = slots.get(element);
    if (slot?.yang === undefined || slot.yin === undefined) return [];
    const pole = poleOf(personality, element);
    return [{ element, yang: slot.yang, yin: slot.yin, pole }];
  });
  pairs.sort((a, b) => {
    const diff = Math.abs(b.pole.yang - b.pole.yin) - Math.abs(a.pole.yang - a.pole.yin);
    if (diff !== 0) return diff;
    const weight = Math.max(b.pole.yang, b.pole.yin) - Math.max(a.pole.yang, a.pole.yin);
    if (weight !== 0) return weight;
    return ORDER.indexOf(a.element) - ORDER.indexOf(b.element);
  });
  const best = pairs[0];
  if (best === undefined) return undefined;
  return [best.yang, best.yin];
}

export function pickListedResponse(
  personality: Personality,
  responses: readonly EventResponse[],
  optionText: string,
): PickedResponse {
  const matched = responses.find((row) => optionText.includes(row.word));
  if (matched !== undefined) {
    return { response: matched, wuxing: WUXING[matched.element] };
  }
  return pickResponse(personality, responses);
}

export function pickResponse(
  personality: Personality,
  responses: readonly EventResponse[],
): PickedResponse {
  let best: EventResponse | undefined;
  let bestAbs = -1;
  let bestOrder = ORDER.length;
  for (const response of responses) {
    const lean = leanOf(personality, response.element);
    if (lean > 0 && response.side !== 'yang') continue;
    if (lean < 0 && response.side !== 'yin') continue;
    if (lean === 0) continue;
    const magnitude = Math.abs(lean);
    const order = ORDER.indexOf(response.element);
    if (magnitude > bestAbs || (magnitude === bestAbs && order < bestOrder)) {
      best = response;
      bestAbs = magnitude;
      bestOrder = order;
    }
  }
  const chosen =
    best ??
    [...responses].sort((a, b) => {
      const byElement = ORDER.indexOf(a.element) - ORDER.indexOf(b.element);
      if (byElement !== 0) return byElement;
      return a.side === b.side ? 0 : a.side === 'yang' ? -1 : 1;
    })[0];
  if (chosen === undefined) {
    throw new RangeError('事件没有可供性格选择的应对');
  }
  return { response: chosen, wuxing: WUXING[chosen.element] };
}
