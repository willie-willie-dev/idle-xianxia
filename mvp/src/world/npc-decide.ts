/**
 * 同世修士这一拍做什么。
 *
 * 没有功法，先去历练拿一本。身上有更好的功法就换上。
 * 修为够了就突破。能化的灵气够 1 点就闭关打坐。空灵气不算。
 * 背包里五种比例加总更高的功法会换上。
 */

import { findTechnique, nextStageOf, nextThresholdOf } from '../data/balance.ts';
import { MEDITATE_QI_MIN, convertibleQi, normalizeQi } from '../systems/qi.ts';
import type { WorldNpc } from '../types.ts';

export type NpcIntent = 'lianxi' | 'breakthrough' | 'meditate';

export function techniqueScore(id: string | null | undefined): number {
  if (typeof id !== 'string' || id.length === 0) return -1;
  const def = findTechnique(id);
  if (def === null) return -1;
  const ratios = def.ratios;
  return ratios.metal + ratios.wood + ratios.water + ratios.fire + ratios.earth;
}

/** 背包里综合效率最高的那本。没有功法返回 null。 */
export function bestTechniqueId(npc: WorldNpc): string | null {
  let best: string | null = null;
  let score = -1;
  for (const item of npc.inventory ?? []) {
    if (item.kind !== 'technique') continue;
    const next = techniqueScore(item.techniqueId);
    if (next > score) {
      score = next;
      best = item.techniqueId;
    }
  }
  return best;
}

/** 有更好的功法就换上。返回是否换过。 */
export function equipBestTechnique(npc: WorldNpc): boolean {
  const best = bestTechniqueId(npc);
  if (best === null) return false;
  if (techniqueScore(best) <= techniqueScore(npc.techniqueId)) return false;
  npc.techniqueId = best;
  return true;
}

export function hasTechnique(npc: WorldNpc): boolean {
  if (techniqueScore(npc.techniqueId) >= 0) return true;
  return bestTechniqueId(npc) !== null;
}

export function chooseNpcIntent(npc: WorldNpc): NpcIntent {
  if (!hasTechnique(npc)) return 'lianxi';
  const next = nextStageOf(npc.realm, npc.stage);
  if (next !== null && npc.cultivation >= nextThresholdOf(npc.realm, npc.stage)) {
    return 'breakthrough';
  }
  const technique = findTechnique(npc.techniqueId ?? '');
  const ready = convertibleQi(normalizeQi(npc.qi), npc.spiritRoots, technique);
  if (ready >= MEDITATE_QI_MIN) return 'meditate';
  return 'lianxi';
}
