/**
 * 同世修士的一次历练。
 *
 * 抽取和结算走主角同一套事件池：按自己的境界、阶位、性格门槛抽一条，
 * 再用种子选定选项。修为、体力、背包和剧情标记都写回这名修士。
 */

import {
  ELEMENT_ORDER,
  findConsumable,
  findTechnique,
  STAMINA_INITIAL,
  STAMINA_MAX,
} from '../data/balance.ts';
import { qiForEvent } from '../data/event-sites.ts';
import { pickEvent } from '../event/picker.ts';
import { findEventKind, recordCompletion } from '../event/registry.ts';
import { applyOption } from '../event/resolver.ts';
import type { GameEvent } from '../event/types.ts';
import type { Roots } from '../systems/absorb.ts';
import { addItem } from '../systems/inventory.ts';
import type { QiKey } from '../systems/qi.ts';
import { seedToIndex } from '../systems/rng.ts';
import { spendStamina } from '../systems/stamina.ts';
import type { InventoryItem, WorldNpc, WuXing } from '../types.ts';

export interface NpcLianxiHit {
  id: string;
  title: string;
  /** 这次历练收入的灵气，不直接加修为。 */
  qiGain: number;
  qiKey: QiKey;
  history: string;
}

function qiLabel(key: QiKey): string {
  if (key === 'metal') return '金';
  if (key === 'wood') return '木';
  if (key === 'water') return '水';
  if (key === 'fire') return '火';
  if (key === 'earth') return '土';
  if (key === 'void') return '空';
  return '混沌';
}

const ROOT_OF: Record<WuXing, keyof Roots> = {
  金: 'metal',
  木: 'wood',
  水: 'water',
  火: 'fire',
  土: 'earth',
};

function elementOf(roots: Roots): WuXing {
  let best: WuXing = '木';
  let bestValue = -1;
  for (const element of ELEMENT_ORDER) {
    const value = roots[ROOT_OF[element]];
    if (typeof value === 'number' && value > bestValue) {
      best = element;
      bestValue = value;
    }
  }
  return best;
}

function trimNumber(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

function markDone(npc: WorldNpc, event: GameEvent, day: number): void {
  const doneIds = npc.doneIds ?? [];
  const dailyDone = { ...(npc.dailyDone ?? {}) };
  const kind = findEventKind(event.kind);
  if (kind === null) {
    npc.doneIds = doneIds;
    npc.dailyDone = dailyDone;
    return;
  }
  const patch = recordCompletion(
    kind,
    event.id,
    { doneIds, lastDay: dailyDone, day },
    day,
  );
  npc.doneIds = patch.doneIds ?? doneIds;
  npc.dailyDone = patch.lastDay ?? dailyDone;
}

/**
 * 把已经抽定的事件结算到这名修士身上。`seedAfterPick` 是抽取之后、选项之前的种子。
 */
export function settleNpcEvent(
  npc: WorldNpc,
  event: GameEvent,
  seedAfterPick: number,
  day: number,
): NpcLianxiHit {
  const optionIndex = seedToIndex(seedAfterPick, event.options.length);
  const outcome = applyOption(
    {
      cultivation: npc.cultivation,
      rngSeed: seedAfterPick,
      personality: npc.personality,
      element: elementOf(npc.spiritRoots),
    },
    event,
    optionIndex,
  );
  npc.rngSeed = outcome.nextSeed;
  markDone(npc, event, day);

  const staminaMax = typeof npc.staminaMax === 'number' ? npc.staminaMax : STAMINA_MAX;
  const stamina = typeof npc.stamina === 'number' ? npc.stamina : STAMINA_INITIAL;
  npc.staminaMax = staminaMax;
  npc.stamina = spendStamina(stamina, outcome.staminaCost);

  const flags = new Set(npc.plotFlags ?? []);
  for (const flag of outcome.plotFlags) {
    if (flag.trim().length > 0) flags.add(flag);
  }
  npc.plotFlags = [...flags];

  let inventory = [...(npc.inventory ?? [])];
  const gained: string[] = [];
  for (const techniqueId of outcome.grants) {
    const item: InventoryItem = {
      uid: `${npc.id}:${event.id}:${techniqueId}`,
      kind: 'technique',
      techniqueId,
      fromEventId: event.id,
      obtainedAt: 0,
    };
    const result = addItem(inventory, item);
    inventory = result.inventory;
    if (result.added) gained.push(findTechnique(techniqueId)?.name ?? techniqueId);
  }
  for (const itemId of outcome.itemGrants) {
    const index = inventory.findIndex(
      (entry) => entry.kind === 'consumable' && entry.itemId === itemId,
    );
    if (index >= 0) {
      const current = inventory[index];
      if (current !== undefined && current.kind === 'consumable') {
        inventory[index] = { ...current, count: current.count + 1 };
      }
    } else {
      inventory.push({
        uid: `${npc.id}:${event.id}:${itemId}`,
        kind: 'consumable',
        itemId,
        count: 1,
        fromEventId: event.id,
        obtainedAt: 0,
      });
    }
    gained.push(findConsumable(itemId)?.name ?? itemId);
  }
  npc.inventory = inventory;

  const qiKey = qiForEvent(event);
  const parts = [
    `历练「${event.title}」，${outcome.stance ?? outcome.optionText}，${qiLabel(qiKey)}灵气 +${trimNumber(outcome.cultivationGain)}`,
  ];
  if (outcome.staminaCost > 0) parts.push(`体力 -${outcome.staminaCost}`);
  if (gained.length > 0) parts.push(`获得${gained.join('、')}`);
  return {
    id: event.id,
    title: event.title,
    qiGain: outcome.cultivationGain,
    qiKey,
    history: `${parts.join('，')}。`,
  };
}

/** 双人入座：记下完成，不发单人回报。种子停在座位抽取之后。 */
export function noteNpcJoined(npc: WorldNpc, event: GameEvent, seed: number, day: number): void {
  npc.rngSeed = seed;
  markDone(npc, event, day);
}

/**
 * 让这名同世修士自己走一次历练。池子抽空时只推进种子，不改修为。
 * 这里不把双人当选择；双人座位只在主角推进时排。
 * 修为增量交给世界节拍加总，其余回报直接写在修士身上。
 */
export function runNpcLianxi(npc: WorldNpc, day: number): NpcLianxiHit | null {
  const seed = typeof npc.rngSeed === 'number' && Number.isFinite(npc.rngSeed)
    ? Math.trunc(npc.rngSeed)
    : 1;
  const picked = pickEvent({
    realm: npc.realm,
    stage: npc.stage,
    doneIds: npc.doneIds ?? [],
    dailyDone: { ...(npc.dailyDone ?? {}) },
    day,
    seed,
    personality: npc.personality,
  });
  if (picked.event === null) {
    npc.rngSeed = picked.nextSeed;
    return null;
  }
  return settleNpcEvent(npc, picked.event, picked.nextSeed, day);
}
