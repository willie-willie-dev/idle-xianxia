/**
 * 事件模块配置。换数据源或加一种类别，改这份表，或在运行时 register。
 * 池子、抽取、结算都不读具体文件名。
 */

import { DAILY_COOLDOWN_DAYS } from '../data/balance.ts';
import { DAILY_EVENTS } from '../data/daily-events.ts';
import { EVENTS } from '../data/events.ts';
import { TOGETHER_EVENTS } from '../data/together-events.ts';
import type { EventKindModule, EventSourceModule } from './registry.ts';

/** 默认数据源：gen-matrix.py 写出的单人奇遇、空的日常、多人奇遇。 */
export const eventSources: readonly EventSourceModule[] = [
  { id: 'lianxi-story', load: () => EVENTS },
  { id: 'lianxi-daily', load: () => DAILY_EVENTS },
  { id: 'lianxi-together', load: () => TOGETHER_EVENTS },
];

/** 默认类别。priority 越小越先抽。 */
export const eventKinds: readonly EventKindModule[] = [
  { kind: 'story', priority: 0, completion: 'permanent' },
  {
    kind: 'daily',
    priority: 1,
    completion: 'cooldown',
    cooldownDays: DAILY_COOLDOWN_DAYS,
  },
];
