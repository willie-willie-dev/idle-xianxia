/**
 * 历练奇遇。正文由 tools/event-gen/gen-matrix.py 按冻结世界一次生成。
 * 单人事件在这里。多人事件从同一份池里分出去。
 */

import raw from '../../../tools/event-gen/out/events.json' with { type: 'json' };
import type { GameEvent } from '../event/types.ts';
import { bindEventSites } from './event-sites.ts';
import { HELD_LAND_NAMES } from './locations.ts';

const loaded = raw as { events: readonly GameEvent[] };

/** 历练池。空寂、混沌的事件先留在文件里，不进抽取。 */
export const MATRIX_EVENTS: readonly GameEvent[] = bindEventSites(loaded.events).filter(
  (event) => !HELD_LAND_NAMES.has(event.location ?? ''),
);

export const EVENTS: readonly GameEvent[] = MATRIX_EVENTS.filter((event) => event.together !== true);
