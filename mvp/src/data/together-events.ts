/**
 * 多人历练。与单人同一份世界奇遇池，见 tools/event-gen/gen-matrix.py。
 */

import type { GameEvent } from '../event/types.ts';
import { MATRIX_EVENTS } from './events.ts';

export const TOGETHER_EVENTS: readonly GameEvent[] = MATRIX_EVENTS.filter(
  (event) => event.together === true,
);
