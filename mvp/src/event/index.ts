/**
 * 事件系统对外服务：抽事件、结算事件、查池子。
 *
 * 纯函数都在 `pool / picker / resolver` 里；这一层只做依赖装配，
 * 允许持有事件池引用（仍不碰 DOM、存储、时间）。
 */

import type { Personality, Realm, WuXing } from '../types.ts';
import { eventPool } from './catalog.ts';
import { pickEvent } from './picker.ts';
import type { CompanyMember } from './picker.ts';
import type { EventPool } from './pool.ts';
import { applyOption } from './resolver.ts';
import type { GameEvent, ResolveResult } from './types.ts';

/** `next()` 需要的角色切片。 */
export interface EventCharacterView {
  realm: Realm;
  stage: GameEvent['stage'];
  rngSeed: number;
  eventState?: { doneIds?: readonly string[] };
  /** 当前游戏日，日常冷却用。 */
  time: { day: number };
  /** 日常事件 id → 上次完成日。 */
  dailyDone?: Record<string, number>;
  /** 有性格门槛的事件要用。不传则带门槛的事件不进候选。 */
  personality?: Personality;
  /** 这名角色自己的同世。不传则所有 together 事件都换掉。 */
  companions?: readonly CompanyMember[];
}

/** `next()` 的返回：事件 + 推进后的种子。 */
export interface NextEventResult {
  event: GameEvent | null;
  seed: number;
}

/** `resolve()` 需要的角色切片。 */
export interface EventResolveView {
  cultivation: number;
  rngSeed: number;
  personality?: Personality;
  element?: WuXing;
}

/** 事件系统服务。 */
export interface EventSystem {
  /** 抽一条当前境界与阶位的事件；奇遇优先，否则取冷却已过的日常。本阶还有事件时不会是 null。 */
  next(character: EventCharacterView): NextEventResult;
  /** 结算指定事件 + 选项；未知事件 / 越界选项抛错。 */
  resolve(
    character: EventResolveView,
    eventId: string,
    optionIndex: number,
  ): ResolveResult;
  /** 全部事件（数据顺序）。 */
  list(): readonly GameEvent[];
  /** 按 id 查事件；未知 id 返回 null。 */
  byId(id: string): GameEvent | null;
  /** 底层事件池（查境界、查全量用）。 */
  readonly pool: EventPool;
}

export interface EventSystemDeps {
  /** 可注入的事件池；缺省用合并后的奇遇 + 日常池。 */
  pool?: EventPool;
}

/** 装配一个事件系统（默认持有全局事件池）。 */
export function createEventSystem(deps: EventSystemDeps = {}): EventSystem {
  const pool = deps.pool ?? eventPool;
  return {
    pool,
    next(character) {
      const picked = pickEvent(
        {
          realm: character.realm,
          stage: character.stage,
          doneIds: character.eventState?.doneIds ?? [],
          dailyDone: character.dailyDone ?? {},
          day: character.time.day,
          seed: character.rngSeed,
          personality: character.personality,
          companions: character.companions,
        },
        pool,
      );
      return { event: picked.event, seed: picked.nextSeed };
    },
    resolve(character, eventId, optionIndex) {
      const event = pool.byId(eventId);
      if (event === null) throw new Error(`未知事件：${eventId}`);
      return applyOption(
        {
          cultivation: character.cultivation,
          rngSeed: character.rngSeed,
          personality: character.personality,
          element: character.element,
        },
        event,
        optionIndex,
      );
    },
    list: () => pool.all(),
    byId: (id) => pool.byId(id),
  };
}

export {
  accompanyingCultivators,
  eligibleEvents,
  eventNeedsCompany,
  pickEvent,
  suitableCompany,
} from './picker.ts';
export { applyOption } from './resolver.ts';
export { createEventPool } from './pool.ts';
export { eventPool } from './catalog.ts';
export type { EventPool } from './pool.ts';
export {
  findEventKind,
  listEventKinds,
  listEventSources,
  recordCompletion,
  registerEventKind,
  registerEventSource,
} from './registry.ts';
export type {
  CompletionMode,
  EventKindModule,
  EventSourceModule,
} from './registry.ts';
export type {
  EventOption,
  EventPoolQuery,
  GameEvent,
  PickEventInput,
  PickEventResult,
  PickResult,
  ResolveResult,
} from './types.ts';
