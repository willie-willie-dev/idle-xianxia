/**
 * 当前世界固定的同世修士。
 *
 * 池子在 tools/world-gen/npcs.json。跟着主角走的是其中五人，换存档角色也不换这五个人。
 * 已经写进存档的五人原样留下，只有缺了或坏了才按这套池子补。
 */

import rosterFile from '../../../tools/world-gen/npcs.json' with { type: 'json' };
import { personalityFromRoots, STAMINA_INITIAL, STAMINA_MAX } from '../data/balance.ts';
import { emptyQi } from '../systems/qi.ts';
import type { InventoryItem, NpcHistoryEntry, Personality, Roots, WorldNpc } from '../types.ts';

export const WORLD_NPC_COUNT = 5;

interface FixedNpc {
  key: string;
  name: string;
  age: number;
  roots: Roots;
  walk?: boolean;
}

const FIXED_ROSTER = rosterFile as FixedNpc[];
const WALKERS = FIXED_ROSTER.filter((npc) => npc.walk === true).slice(0, WORLD_NPC_COUNT);

const PACES = [0.2, 0.25, 0.3, 0.35, 0.4] as const;
const START_CULTIVATION = [3, 6, 11, 4, 8] as const;
const ROOT_KEYS = ['metal', 'wood', 'water', 'fire', 'earth'] as const;

function hash(text: string): number {
  let value = 2166136261;
  for (const char of text) {
    value ^= char.charCodeAt(0);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function clonePersonality(personality: Personality): Personality {
  return {
    fire: { yang: personality.fire.yang, yin: personality.fire.yin },
    water: { yang: personality.water.yang, yin: personality.water.yin },
    wood: { yang: personality.wood.yang, yin: personality.wood.yin },
    metal: { yang: personality.metal.yang, yin: personality.metal.yin },
    earth: { yang: personality.earth.yang, yin: personality.earth.yin },
  };
}

function cloneHistory(history: readonly NpcHistoryEntry[]): NpcHistoryEntry[] {
  return history.map((entry) => ({ day: entry.day, text: entry.text }));
}

function npcLooksValid(value: unknown): value is WorldNpc {
  if (value === null || typeof value !== 'object') return false;
  const npc = value as WorldNpc;
  if (typeof npc.id !== 'string' || npc.id.length === 0) return false;
  if (typeof npc.name !== 'string' || npc.name.length === 0) return false;
  if (typeof npc.cultivation !== 'number' || !Number.isFinite(npc.cultivation)) return false;
  if (typeof npc.pace !== 'number' || !Number.isFinite(npc.pace)) return false;
  if (!Array.isArray(npc.history)) return false;
  if (npc.spiritRoots === undefined || npc.personality === undefined) return false;
  for (const key of ROOT_KEYS) {
    if (typeof npc.spiritRoots[key] !== 'number') return false;
    const pole = npc.personality[key];
    if (pole === undefined || typeof pole.yang !== 'number' || typeof pole.yin !== 'number') {
      return false;
    }
  }
  return true;
}

function cloneInventory(inventory: readonly InventoryItem[] | undefined): InventoryItem[] {
  if (!Array.isArray(inventory)) return [];
  return inventory.map((item) => ({ ...item }));
}

function cloneNpc(npc: WorldNpc): WorldNpc {
  return {
    ...npc,
    spiritRoots: { ...npc.spiritRoots },
    personality: clonePersonality(npc.personality),
    history: cloneHistory(npc.history),
    qi: npc.qi === undefined ? emptyQi() : { ...npc.qi },
    techniqueId: typeof npc.techniqueId === 'string' ? npc.techniqueId : null,
    rngSeed: typeof npc.rngSeed === 'number' && Number.isFinite(npc.rngSeed)
      ? Math.trunc(npc.rngSeed)
      : hash(npc.id) || 1,
    doneIds: Array.isArray(npc.doneIds) ? [...npc.doneIds] : [],
    dailyDone: { ...(npc.dailyDone ?? {}) },
    stamina: typeof npc.stamina === 'number' && Number.isFinite(npc.stamina)
      ? npc.stamina
      : STAMINA_INITIAL,
    staminaMax: typeof npc.staminaMax === 'number' && Number.isFinite(npc.staminaMax)
      ? npc.staminaMax
      : STAMINA_MAX,
    plotFlags: Array.isArray(npc.plotFlags) ? [...npc.plotFlags] : [],
    inventory: cloneInventory(npc.inventory),
  };
}

/** 按固定池子生成跟着主角走的五人。名字、灵根、头像套装不随存档角色改变。 */
export function seedWorldNpcs(characterId: string): WorldNpc[] {
  if (WALKERS.length < WORLD_NPC_COUNT) {
    throw new Error('同世池子里跟着走的人不足五名');
  }
  return WALKERS.map((npc, index) => {
    const spiritRoots = { ...npc.roots };
    return {
      id: `${characterId}:npc:${index}`,
      name: npc.name,
      realm: '炼气',
      stage: index === 2 ? '中期' : '前期',
      cultivation: START_CULTIVATION[index] ?? 1,
      spiritRoots,
      personality: personalityFromRoots(spiritRoots),
      qi: emptyQi(),
      techniqueId: null,
      pace: PACES[index] ?? 0.2,
      history: [{ day: 1, text: `${npc.name}入世，灵根已定，开始自行修行。` }],
      rngSeed: hash(`${characterId}:seed:${index}`) || 1,
      doneIds: [],
      dailyDone: {},
      stamina: STAMINA_INITIAL,
      staminaMax: STAMINA_MAX,
      plotFlags: [],
      inventory: [],
      avatarSet: `npc-${npc.key}`,
    };
  });
}

/** 名单上能看见的最近一条。没有记录时给一句空状态。 */
export function npcRecentLine(history: readonly { text: string }[], limit = 18): string {
  const last = history[history.length - 1];
  const text = last?.text.replace(/\s+/g, '') ?? '';
  if (text.length === 0) return '尚无近况';
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

/** 存档里已经有完整的五人就留下；否则按角色 id 补一套。 */
export function ensureWorldNpcs(characterId: string, raw: unknown): WorldNpc[] {
  if (Array.isArray(raw) && raw.length === WORLD_NPC_COUNT && raw.every(npcLooksValid)) {
    return raw.map((npc) => cloneNpc(npc));
  }
  return seedWorldNpcs(characterId);
}
