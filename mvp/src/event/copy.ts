/**
 * 历练文案：共同经过之外，再按这次的性格和成败各挑一句。
 * 不同的句子放进括弧，并写上检定原因。
 */

import type { PersonalityElement } from '../types.ts';
import type { AdventureCheck, OutcomeTier } from '../systems/personality.ts';
import { tierLabel } from '../systems/personality.ts';
import type { EventOption } from './types.ts';

const ELEMENT_ROW: Record<AdventureCheck['element'], PersonalityElement> = {
  金: 'metal',
  木: 'wood',
  水: 'water',
  火: 'fire',
  土: 'earth',
};

type Side = 'yang' | 'yin';
type CheckSide = 'success' | 'failure';

/** 大成、成功算成功；失手、大败算失败。 */
export function checkSide(tier: OutcomeTier): CheckSide {
  return tier === 'huge-success' || tier === 'success' ? 'success' : 'failure';
}

const PERSONALITY_VOICE: Record<
  PersonalityElement,
  Record<Side, (choice: string) => string>
> = {
  fire: {
    yang: (choice) => `热血催着你把「${choice}」立刻做满，不肯留到下一刻`,
    yin: (choice) => `贪婪让你先算「${choice}」能落到自己手里多少`,
  },
  water: {
    yang: (choice) => `包容让你做「${choice}」时把旁人的难处也担上`,
    yin: (choice) => `沉溺让你陷在「${choice}」里，收不住手`,
  },
  wood: {
    yang: (choice) => `传承让你按前人的法子把「${choice}」一步步做完`,
    yin: (choice) => `侵夺让你做「${choice}」时想把好处占尽`,
  },
  metal: {
    yang: (choice) => `守正让你按「${choice}」该有的分寸去做，不走偏门`,
    yin: (choice) => `冷酷让你做「${choice}」时不留情面，只求做完`,
  },
  earth: {
    yang: (choice) => `厚德让你踏实把「${choice}」做完，不讨巧`,
    yin: (choice) => `吝啬让你做「${choice}」时处处省一手`,
  },
};

const CHECK_VOICE: Record<CheckSide, (choice: string) => string> = {
  success: (choice) => `「${choice}」做成了，该得的都进了手里`,
  failure: (choice) => `「${choice}」没做成，只剩半截结果`,
};

function pickLine(custom: string | undefined, fallback: string): string {
  const text = custom?.trim();
  return text !== undefined && text.length > 0 ? text : fallback;
}

/** 共同经过后面接两处括弧：性格原因，检定原因。 */
export function variantOutcome(base: string, check: AdventureCheck, option: EventOption): string {
  const row = ELEMENT_ROW[check.element];
  const even = check.lean === 0;
  const side: Side = check.lean < 0 ? 'yin' : 'yang';
  const word = even ? '心性持平' : side === 'yang' ? check.yangWord : check.yinWord;
  const choice = option.text;
  const personalityLine = even
    ? `心性持平，做「${choice}」时没有被哪一面拽偏`
    : pickLine(option.personalityText?.[row]?.[side], PERSONALITY_VOICE[row][side](choice));
  const result = checkSide(check.tier);
  const checkLine = pickLine(option.checkText?.[result], CHECK_VOICE[result](choice));
  return `${base}（性格：${word}。${personalityLine}）（检定：${tierLabel(check.tier)}。${checkLine}）`;
}
