/**
 * 多人历练。由 tools/event-gen/gen-events.py --family together 写出。
 */

import raw from '../../../tools/event-gen/out/together-30.json' with { type: 'json' };
import type { GameEvent } from '../event/types.ts';
import { bindEventSites } from './event-sites.ts';

export const TOGETHER_EVENTS: readonly GameEvent[] = bindEventSites(raw as readonly GameEvent[]);
