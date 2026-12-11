/**
 * 《登仙·MVP》灵地数据。
 *
 * 结构直接用 `systems/absorb.ts` 的 `Location`，吸收函数与数据同源。
 */

import type { Location } from '../systems/absorb.ts';
import type { QiKey } from '../systems/qi.ts';

/** 灵地：旧的五行浓度仍留给吸收公式，dominant 是闭关时的主灵气。 */
export interface SpiritLand extends Location {
  dominant: QiKey;
}

/** 火山：火 200 + 土 30（吸收公式用例）。闭关主出火灵气。 */
export const VOLCANO: SpiritLand = {
  id: 'volcano',
  name: '火山',
  dominant: 'fire',
  spirits: [
    { type: '火', amount: 200 },
    { type: '土', amount: 30 },
  ],
};

/** 灵泉：水 200 + 木 50。闭关主出水灵气。 */
export const SPIRIT_SPRING: SpiritLand = {
  id: 'spirit-spring',
  name: '灵泉',
  dominant: 'water',
  spirits: [
    { type: '水', amount: 200 },
    { type: '木', amount: 50 },
  ],
};

export const METAL_VEIN: SpiritLand = {
  id: 'metal-vein',
  name: '金脉',
  dominant: 'metal',
  spirits: [{ type: '金', amount: 200 }],
};

export const WOOD_GROVE: SpiritLand = {
  id: 'wood-grove',
  name: '青林',
  dominant: 'wood',
  spirits: [{ type: '木', amount: 200 }],
};

export const EARTH_FIELD: SpiritLand = {
  id: 'earth-field',
  name: '厚土',
  dominant: 'earth',
  spirits: [{ type: '土', amount: 200 }],
};

export const VOID_RIFT: SpiritLand = {
  id: 'void-rift',
  name: '空寂',
  dominant: 'void',
  spirits: [],
};

export const CHAOS_SEA: SpiritLand = {
  id: 'chaos-sea',
  name: '混沌',
  dominant: 'chaos',
  spirits: [],
};

/** 全部灵地：金木水火土、空、混沌。定义留着，历练先不抽后两块。 */
export const LOCATIONS: readonly SpiritLand[] = [
  METAL_VEIN,
  WOOD_GROVE,
  SPIRIT_SPRING,
  VOLCANO,
  EARTH_FIELD,
  VOID_RIFT,
  CHAOS_SEA,
];

/** 空寂、混沌先退出历练。地点定义还在，回头把这两个名字从这里拿掉就回到池子里。 */
export const HELD_LAND_NAMES: ReadonlySet<string> = new Set(['空寂', '混沌']);

/** 当前历练会送到的灵地。 */
export const PLAYABLE_LOCATIONS: readonly SpiritLand[] = LOCATIONS.filter(
  (land) => !HELD_LAND_NAMES.has(land.name),
);

/** 缺省灵地：火山。 */
export const DEFAULT_LOCATION_ID = VOLCANO.id;

/** 按灵地名字取；金脉、空寂这类。找不到时返回 undefined。 */
export function findLocationByName(name: string | undefined): SpiritLand | undefined {
  if (name === undefined || name === '') return undefined;
  return LOCATIONS.find((location) => location.name === name);
}

/** 按 id 取灵地；找不到时回落到缺省灵地。 */
export function findLocation(id: string | undefined): SpiritLand {
  if (id !== undefined) {
    const hit = LOCATIONS.find((location) => location.id === id);
    if (hit !== undefined) return hit;
  }
  return VOLCANO;
}
