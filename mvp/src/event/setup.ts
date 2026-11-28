/**
 * 把 config.ts 里的来源和类别注册进运行时。重复 import 只注册一次。
 */

import { eventKinds, eventSources } from './config.ts';
import { registerEventKind, registerEventSource } from './registry.ts';

let ready = false;

export function registerConfiguredEvents(): void {
  if (ready) return;
  ready = true;
  for (const source of eventSources) registerEventSource(source);
  for (const kind of eventKinds) registerEventKind(kind);
}

registerConfiguredEvents();
