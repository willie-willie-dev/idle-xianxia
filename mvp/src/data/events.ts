/**
 * 历练奇遇。正文由 tools/event-gen/gen-lianxi.py 一次生成，不要在这里手写。
 */

import raw from '../../../tools/event-gen/out/lianxi-100.json' with { type: 'json' };
import type { GameEvent } from '../event/types.ts';
import { bindEventSites } from './event-sites.ts';

const all = bindEventSites(raw as readonly GameEvent[]);

export const EVENTS: readonly GameEvent[] = all.filter((event) => event.kind === 'story');
