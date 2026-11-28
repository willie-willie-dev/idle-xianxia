/**
 * 每个存档角色自己的五名同世修士。
 *
 * 名单由角色 id 决定，所以浮生和云中鹤各有各的世界，不会合成一池。
 * 已经写进存档的五人原样留下，只有缺了或坏了才按 id 重新生成。
 */

import { personalityFromRoots, STAMINA_INITIAL, STAMINA_MAX } from '../data/balance.ts';
import { emptyQi } from '../systems/qi.ts';
import type { InventoryItem, NpcHistoryEntry, Personality, Roots, WorldNpc } from '../types.ts';

export const WORLD_NPC_COUNT = 5;

const NAME_POOL = [
  '林晚照',
  '赵石',
  '苏清商',
  '顾沉舟',
  '阿禾',
  '沈砧',
  '白露',
  '江晚',
  '陈柿',
  '周衡',
  '秦桑',
  '叶沉',
  '吴柿',
  '韩照',
  '方迟',
] as const;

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

function pickNames(seed: number): string[] {
  const pool = [...NAME_POOL];
  const picked: string[] = [];
  let state = seed >>> 0;
  while (picked.length < WORLD_NPC_COUNT) {
    const index = state % pool.length;
    picked.push(pool[index] ?? pool[0]);
    pool.splice(index, 1);
    state = (Math.imul(state, 1664525) + index + 1) >>> 0;
  }
  return picked;
}

/** 五个正数，合计恰好 100。 */
function rootsFromSeed(seed: number): Roots {
  const weights = ROOT_KEYS.map((_, index) => ((seed >>> (index * 5)) & 31) + 8);
  const sum = weights.reduce((total, item) => total + item, 0);
  const roots = {} as Roots;
  let used = 0;
  ROOT_KEYS.forEach((key, index) => {
    if (index === ROOT_KEYS.length - 1) {
      roots[key] = 100 - used;
      return;
    }
    const value = Math.max(1, Math.round((weights[index] / sum) * 100));
    roots[key] = value;
    used += value;
  });
  if (roots.earth < 1) {
    const need = 1 - roots.earth;
    roots.earth = 1;
    roots.metal = Math.max(1, roots.metal - need);
  }
  const drift = 100 - ROOT_KEYS.reduce((total, key) => total + roots[key], 0);
  roots.metal += drift;
  return roots;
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

/** 按角色 id 生成五名同世修士。同一 id 每次结果相同。 */
export function seedWorldNpcs(characterId: string): WorldNpc[] {
  const names = pickNames(hash(characterId));
  return names.map((name, index) => {
    const spiritRoots = rootsFromSeed(hash(`${characterId}:${index}:${name}`));
    return {
      id: `${characterId}:npc:${index}`,
      name,
      realm: '炼气',
      stage: index === 2 ? '中期' : '前期',
      cultivation: START_CULTIVATION[index] ?? 1,
      spiritRoots,
      personality: personalityFromRoots(spiritRoots),
      qi: emptyQi(),
      techniqueId: null,
      pace: PACES[index] ?? 0.2,
      history: [{ day: 1, text: `${name}入世，灵根已定，开始自行修行。` }],
      rngSeed: hash(`${characterId}:seed:${index}`) || 1,
      doneIds: [],
      dailyDone: {},
      stamina: STAMINA_INITIAL,
      staminaMax: STAMINA_MAX,
      plotFlags: [],
      inventory: [],
    };
  });
}

/** 存档里已经有完整的五人就留下；否则按角色 id 补一套。 */
export function ensureWorldNpcs(characterId: string, raw: unknown): WorldNpc[] {
  if (Array.isArray(raw) && raw.length === WORLD_NPC_COUNT && raw.every(npcLooksValid)) {
    return raw.map((npc) => cloneNpc(npc));
  }
  return seedWorldNpcs(characterId);
}
