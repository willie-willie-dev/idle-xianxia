/**
 * 事件模块注册表。
 *
 * 数据源和类型规则都从这里进池子。新增一种来源或一种类别，
 * 调用 register，不必改抽取和结算的核心分支。
 */

import type { GameEvent } from './types.ts';

/** 完成记录方式。permanent 进 doneIds；cooldown 记下完成日；always 不记账。 */
export type CompletionMode = 'permanent' | 'cooldown' | 'always';

/** 抽取时能看到的完成记录。 */
export interface CompletionContext {
  doneIds: readonly string[];
  /** 事件 id → 上次完成日。日常冷却用，别的 cooldown 类型也共用这份表。 */
  lastDay: Readonly<Record<string, number>>;
  day: number;
}

/** 结算后写回存档的增量。 */
export interface CompletionPatch {
  doneIds?: string[];
  lastDay?: Record<string, number>;
}

/** 一种事件类别的抽取优先级和完成规则。 */
export interface EventKindModule {
  kind: string;
  /** 越小越先抽。奇遇 0，日常 1。 */
  priority: number;
  completion: CompletionMode;
  /** completion 为 cooldown 时的间隔天数。 */
  cooldownDays?: number;
}

/** 一份事件数据。load 在建池时调用。 */
export interface EventSourceModule {
  id: string;
  load(): readonly GameEvent[];
}

const sources = new Map<string, EventSourceModule>();
const kinds = new Map<string, EventKindModule>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** 注册或替换一个数据源。替换同 id 会重建默认池。 */
export function registerEventSource(source: EventSourceModule): void {
  sources.set(source.id, source);
  notify();
}

/** 注册或替换一种事件类别。 */
export function registerEventKind(kind: EventKindModule): void {
  kinds.set(kind.kind, kind);
  notify();
}

/** 数据源变更时回调。默认池用它来重建索引。 */
export function onSourcesChanged(listener: () => void): void {
  listeners.add(listener);
}

export function listEventSources(): readonly EventSourceModule[] {
  return [...sources.values()];
}

export function listEventKinds(): EventKindModule[] {
  return [...kinds.values()].sort((a, b) => a.priority - b.priority || a.kind.localeCompare(b.kind));
}

export function findEventKind(kind: string): EventKindModule | null {
  return kinds.get(kind) ?? null;
}

/** 按注册顺序拼出全部事件。 */
export function loadRegisteredEvents(): GameEvent[] {
  const loaded: GameEvent[] = [];
  for (const source of sources.values()) {
    loaded.push(...source.load());
  }
  return loaded;
}

/** 这条事件现在能不能进候选。未注册的类别不可抽。 */
export function isKindAvailable(
  module: EventKindModule,
  eventId: string,
  ctx: CompletionContext,
): boolean {
  if (module.completion === 'always') return true;
  if (module.completion === 'permanent') return !ctx.doneIds.includes(eventId);
  const cooldown = module.cooldownDays ?? 0;
  const last = ctx.lastDay[eventId];
  if (last === undefined) return true;
  return ctx.day - last >= cooldown;
}

/** 结算后的完成记录。未注册类别不写档。 */
export function recordCompletion(
  module: EventKindModule,
  eventId: string,
  ctx: CompletionContext,
  dayAfter: number,
): CompletionPatch {
  if (module.completion === 'permanent') {
    if (ctx.doneIds.includes(eventId)) return {};
    return { doneIds: [...ctx.doneIds, eventId] };
  }
  if (module.completion === 'cooldown') {
    return { lastDay: { ...ctx.lastDay, [eventId]: dayAfter } };
  }
  return {};
}
