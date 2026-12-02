/**
 * 正文里的〈npc〉只是占位。只有当前真正同行的人，才在显示时换上名字。
 */

import type { GameEvent } from './types.ts';
import { accompanyingCultivators, type CompanyMember } from './picker.ts';

export const NPC_SLOT = '〈npc〉';

export function facingName(
  event: GameEvent,
  companions: readonly CompanyMember[] | undefined,
): string | undefined {
  const company = accompanyingCultivators(event, companions);
  if (company.length > 0) return company[0];
  return undefined;
}

export function fillNpcSlot(text: string, name: string | undefined): string {
  if (name === undefined || name === '' || !text.includes(NPC_SLOT)) return text;
  return text.replaceAll(NPC_SLOT, name);
}
