/**
 * 历练日常。与奇遇同一次生成，见 tools/event-gen/gen-lianxi.py。
 */

import raw from '../../../tools/event-gen/out/lianxi-100.json' with { type: 'json' };
import type { GameEvent } from '../event/types.ts';
import { bindEventSites } from './event-sites.ts';

const all = bindEventSites(raw as readonly GameEvent[]);

export const DAILY_EVENTS: readonly GameEvent[] = all.filter((event) => event.kind === 'daily');
