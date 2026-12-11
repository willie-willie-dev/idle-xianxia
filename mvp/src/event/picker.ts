/**
 * 事件抽取：奇遇优先，日常按冷却。
 *
 * 纯函数，保留原有 LCG（`systems/rng.ts`）：同种子同池长结果稳定，
 * 返回的 `nextSeed` 必须由调用方存回角色。
 */

import type { Personality, Realm } from '../types.ts';
import { nextSeed, seedToIndex } from '../systems/rng.ts';
import { eventPool } from './catalog.ts';
import type { EventPool } from './pool.ts';
import {
  isKindAvailable,
  listEventKinds,
} from './registry.ts';
import type { EventKindModule } from './registry.ts';
import type { GameEvent, PickResult } from './types.ts';

/** 候选池：同境界、同阶位且不在 `doneIds` 里的事件，保持数据顺序。 */
export function eligibleEvents(
  realm: Realm,
  stage: GameEvent['stage'],
  doneIds: readonly string[],
  pool: EventPool = eventPool,
): GameEvent[] {
  return pool.eligible({ realm, stage, doneIds });
}

/**
 * 抽一条事件。
 *
 * 类别顺序和冷却都来自已注册的 EventKindModule，不在这里写死奇遇/日常。
 * 本阶还有过得了门槛的事件时不会返回 null：冷却挡住时改抽一条日常。性格门槛仍然生效。
 * 种子仍然推进。灵地不参与抽取。
 * `kinds` 可注入，用来试一种尚未写进默认配置的新类别。
 */
/** 同世里能一起走这条历练的人。名字只给弹窗显示。 */
export interface CompanyMember {
  realm: Realm;
  stage: GameEvent['stage'];
  name?: string;
}

/** 这条是不是双人座位。 */
export function eventNeedsCompany(event: GameEvent): boolean {
  return event.together === true;
}

/**
 * 座位过滤。
 * `any` 把单人和双人都留下，当作这一次的选择，不看同世在不在场。
 * `solo` / `duo` 只留一边。
 * 不写时沿用同世门槛：双人必须已经有同境界、同阶位的人。
 */
function seatAllows(
  event: GameEvent,
  seat: 'any' | 'solo' | 'duo' | undefined,
  companions: readonly CompanyMember[] | undefined,
): boolean {
  if (seat === 'any') return true;
  if (seat === 'solo') return event.together !== true;
  if (seat === 'duo') return event.together === true;
  return suitableCompany(event, companions);
}

/**
 * 没写 together 的事件谁都能单独走。
 * 写了 together 的，同世里必须有一名境界、阶位都与事件相同的人。
 * 没传同世名单，或名单里没有这样的人，这条就不能抽。
 */
export function suitableCompany(
  event: GameEvent,
  companions: readonly CompanyMember[] | undefined,
): boolean {
  if (!eventNeedsCompany(event)) return true;
  if (companions === undefined) return false;
  return companions.some(
    (person) => person.realm === event.realm && person.stage === event.stage,
  );
}

/** 这条多人历练实际同行的人，按境界和阶位从同世里点名。 */
export function accompanyingCultivators(
  event: GameEvent,
  companions: readonly CompanyMember[] | undefined,
): string[] {
  if (!eventNeedsCompany(event) || companions === undefined) return [];
  return companions
    .filter((person) => person.realm === event.realm && person.stage === event.stage)
    .flatMap((person) => (person.name !== undefined && person.name !== '' ? [person.name] : []));
}

function gateAllows(event: GameEvent, personality: Personality | undefined): boolean {
  const gate = event.gate;
  if (gate === undefined) return true;
  if (personality === undefined) return false;
  const pole = personality[gate.element];
  const value = gate.side === 'yin' ? pole?.yin : pole?.yang;
  return typeof value === 'number' && Number.isFinite(value) && value >= gate.min;
}

export function pickEvent(
  input: {
    realm: Realm;
    stage: GameEvent['stage'];
    doneIds: readonly string[];
    dailyDone: Record<string, number>;
    day: number;
    seed: number;
    personality?: Personality;
    /** 这名角色自己的同世。不传、且没写 seat 时，所有 together 事件都换掉。 */
    companions?: readonly CompanyMember[];
    /** 见 `seatAllows`。主角推进走 any / solo / duo，不再靠同世名单放行双人。 */
    seat?: 'any' | 'solo' | 'duo';
  },
  pool: EventPool = eventPool,
  kinds: readonly EventKindModule[] = listEventKinds(),
): PickResult {
  const rolled = nextSeed(input.seed);
  const ctx = {
    doneIds: input.doneIds,
    lastDay: input.dailyDone,
    day: input.day,
  };
  for (const module of [...kinds].sort((a, b) => a.priority - b.priority)) {
    const bucket = pool
      .byKind({ realm: input.realm, stage: input.stage, kind: module.kind })
      .filter((event) => isKindAvailable(module, event.id, ctx))
      .filter((event) => gateAllows(event, input.personality))
      .filter((event) => seatAllows(event, input.seat, input.companions));
    if (bucket.length > 0) {
      return {
        event: bucket[seedToIndex(rolled, bucket.length)],
        nextSeed: rolled,
      };
    }
  }
  // 本阶仍有过得了门槛的事件时不能空手。冷却放开，优先重抽日常，避免把已完成的奇遇再演一遍。
  const stageAll: GameEvent[] = [];
  for (const module of [...kinds].sort((a, b) => a.priority - b.priority)) {
    stageAll.push(
      ...pool
        .byKind({ realm: input.realm, stage: input.stage, kind: module.kind })
        .filter((event) => gateAllows(event, input.personality))
        .filter((event) => seatAllows(event, input.seat, input.companions)),
    );
  }
  const dailies = stageAll.filter((event) => event.kind === 'daily');
  const fallback = dailies.length > 0 ? dailies : stageAll;
  if (fallback.length > 0) {
    return {
      event: fallback[seedToIndex(rolled, fallback.length)] ?? null,
      nextSeed: rolled,
    };
  }
  return { event: null, nextSeed: rolled };
}
