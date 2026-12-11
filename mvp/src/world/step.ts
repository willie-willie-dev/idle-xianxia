/**
 * 一个角色的世界节拍。
 *
 * 钟只有一只，就是这个世界的 `clock`。主角和五名同世修士一起走进来，
 * 一起走出去。事件也是一批进、一批出。
 * 原来只推主角的那一次结算，是这里只放进一名主角、零条或一条事件的特例。
 */

import { createTimeService } from '../time/time-service.ts';
import type { TimeService } from '../time/time-service.ts';
import type { TimeReason, TimeState } from '../time/types.ts';
import { findTechnique, nextThresholdOf } from '../data/balance.ts';
import type { QiKey, QiPool } from '../systems/qi.ts';
import {
  addQi,
  convertHeldQi,
  normalizeQi,
} from '../systems/qi.ts';
import type { Roots } from '../systems/absorb.ts';
import { tryBreakthrough } from '../systems/breakthrough.ts';
import type { Technique, WorldNpc } from '../types.ts';
import type { NpcBeat } from '../event/advance.ts';
import { chooseNpcIntent, equipBestTechnique } from './npc-decide.ts';
import { noteNpcJoined, runNpcLianxi, settleNpcEvent } from './npc-lianxi.ts';
import { weekOfDay } from '../event/weeks.ts';
import { ensureWorldNpcs } from './roster.ts';

const HISTORY_LIMIT = 30;

/** 这一拍里某人修为的直接增减。主角的吸收、突破走这里。 */
export interface WorldDelta {
  actorId: string;
  cultivationDelta: number;
}

/** 送进世界的一条事件。修为增量在进来之前已经算好。 */
export interface WorldEventIn {
  id: string;
  actorId: string;
  title: string;
  cultivationGain: number;
  /** 历练收入的灵气。不写则不加。 */
  qiGain?: number;
  /** 收入的灵气种类。不写则是混沌。 */
  qiKey?: QiKey;
}

/** 走出世界的一条事件：落在谁身上，结算后修为是多少。 */
export interface WorldEventOut {
  id: string;
  actorId: string;
  title: string;
  cultivationGain: number;
  cultivation: number;
}

export interface WorldStepInput {
  clock: TimeState;
  days: number;
  reason: TimeReason;
  protagonistId: string;
  protagonistCultivation: number;
  protagonistQi?: QiPool;
  protagonistRoots?: Roots;
  protagonistTechnique?: Technique | null;
  npcs: readonly WorldNpc[];
  deltas?: readonly WorldDelta[];
  events?: readonly WorldEventIn[];
  /** 主角这一次历练已经替同世排好的座位。有则历练不再当场重抽。 */
  npcBeats?: readonly NpcBeat[];
  /** 和主角坐在一起的同世。 */
  partnerId?: string | null;
}

export interface WorldStepResult {
  clock: TimeState;
  cultivation: number;
  qi: QiPool;
  npcs: WorldNpc[];
  events: WorldEventOut[];
}

function qiLabel(key: QiKey): string {
  if (key === 'metal') return '金';
  if (key === 'wood') return '木';
  if (key === 'water') return '水';
  if (key === 'fire') return '火';
  if (key === 'earth') return '土';
  if (key === 'void') return '空';
  return '混沌';
}

function trimNumber(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

function remember(npc: WorldNpc, day: number, text: string): void {
  npc.history = [...npc.history, { day, text }].slice(-HISTORY_LIMIT);
}

/**
 * 推进一次世界。
 *
 * 时钟只走一遍。主角修为只吃显式增量和点名到他的事件。
 * 天数大于 0 时，同世修士按自己的选择行动。
 * 闭关打坐和历练即使传入 0 天，也至少走一天。
 */
export function stepWorld(
  input: WorldStepInput,
  time: TimeService = createTimeService(),
): WorldStepResult {
  const days =
    input.reason.kind === 'absorb' || input.reason.kind === 'event'
      ? Math.max(1, input.days)
      : input.days;
  const advanced = time.advance(input.clock, days, input.reason);
  const npcs = ensureWorldNpcs(input.protagonistId, input.npcs);
  let protagonistQi = normalizeQi(input.protagonistQi);
  const cultivation = new Map<string, number>();
  cultivation.set(input.protagonistId, input.protagonistCultivation);
  for (const npc of npcs) cultivation.set(npc.id, npc.cultivation);

  for (const delta of input.deltas ?? []) {
    const current = cultivation.get(delta.actorId);
    if (current === undefined) continue;
    cultivation.set(delta.actorId, current + delta.cultivationDelta);
  }

  const events: WorldEventOut[] = [];
  for (const event of input.events ?? []) {
    const current = cultivation.get(event.actorId);
    if (current === undefined) continue;
    const next = current + event.cultivationGain;
    cultivation.set(event.actorId, next);
    events.push({
      id: event.id,
      actorId: event.actorId,
      title: event.title,
      cultivationGain: event.cultivationGain,
      cultivation: next,
    });
    const qiGain = event.qiGain ?? 0;
    const qiKey = event.qiKey ?? 'chaos';
    if (qiGain > 0) {
      if (event.actorId === input.protagonistId) {
        protagonistQi = addQi(protagonistQi, qiKey, qiGain);
      } else {
        const holder = npcs.find((item) => item.id === event.actorId);
        if (holder !== undefined) holder.qi = addQi(normalizeQi(holder.qi), qiKey, qiGain);
      }
    }
    const npc = npcs.find((item) => item.id === event.actorId);
    const withProtagonist = event.actorId === input.partnerId;
    if (npc !== undefined && (event.cultivationGain !== 0 || qiGain > 0 || withProtagonist)) {
      const bits = [
        event.cultivationGain !== 0 ? `修为 +${trimNumber(event.cultivationGain)}` : '',
        qiGain > 0 ? `${qiLabel(qiKey)}灵气 +${trimNumber(qiGain)}` : '',
      ].filter((bit) => bit.length > 0);
      const head = withProtagonist
        ? `与你一同历练「${event.title}」`
        : `经历「${event.title}」`;
      const tail = bits.length > 0 ? `，${bits.join('，')}` : '';
      remember(npc, advanced.state.day, `${head}${tail}。`);
    }
  }

  if (days > 0) {
    for (const npc of npcs) {
      npc.qi = normalizeQi(npc.qi);
      if (equipBestTechnique(npc)) {
        const name = findTechnique(npc.techniqueId ?? '')?.name ?? npc.techniqueId;
        remember(npc, advanced.state.day, `换上功法「${name}」。`);
      }
      const beat = input.npcBeats?.find((item) => item.npcId === npc.id);
      if (beat?.kind === 'join') {
        if (beat.event !== null) noteNpcJoined(npc, beat.event, beat.seed, advanced.state.day);
        else npc.rngSeed = beat.seed;
      } else if (beat?.kind === 'solo') {
        if (beat.event !== null) {
          const lianxi = settleNpcEvent(npc, beat.event, beat.seed, advanced.state.day);
          npc.qi = addQi(normalizeQi(npc.qi), lianxi.qiKey, lianxi.qiGain);
          events.push({
            id: lianxi.id,
            actorId: npc.id,
            title: lianxi.title,
            cultivationGain: 0,
            cultivation: cultivation.get(npc.id) ?? npc.cultivation,
          });
          remember(npc, advanced.state.day, lianxi.history);
          if (equipBestTechnique(npc)) {
            const name = findTechnique(npc.techniqueId ?? '')?.name ?? npc.techniqueId;
            remember(npc, advanced.state.day, `换上功法「${name}」。`);
          }
        } else {
          npc.rngSeed = beat.seed;
        }
      } else if (beat === undefined) {
        const intent = chooseNpcIntent(npc);
        if (intent === 'breakthrough') {
          const current = cultivation.get(npc.id) ?? npc.cultivation;
          const result = tryBreakthrough(
            {
              cultivation: current,
              nextThreshold: nextThresholdOf(npc.realm, npc.stage),
              realm: npc.realm,
              stage: npc.stage,
              successRate: 1,
            },
            npc.rngSeed ?? 1,
          );
          npc.rngSeed = result.nextSeed;
          npc.realm = result.realm;
          npc.stage = result.stage;
          cultivation.set(npc.id, result.cultivation);
          remember(
            npc,
            advanced.state.day,
            result.success
              ? `突破至${result.realm}·${result.stage}，修为 ${trimNumber(result.cultivation)}。`
              : `尝试突破未成，修为 ${trimNumber(result.cultivation)}。`,
          );
        } else if (intent === 'meditate') {
          const def = findTechnique(npc.techniqueId ?? '');
          const converted = def === null
            ? { qi: normalizeQi(npc.qi), cultivationGain: 0, spent: 0 }
            : convertHeldQi(normalizeQi(npc.qi), npc.spiritRoots, def);
          npc.qi = converted.qi;
          const next = Math.max(
            0,
            (cultivation.get(npc.id) ?? npc.cultivation) + converted.cultivationGain,
          );
          cultivation.set(npc.id, next);
          remember(
            npc,
            advanced.state.day,
            `闭关打坐，${trimNumber(converted.spent)} 点灵气化成修为 +${trimNumber(converted.cultivationGain)}。`,
          );
        } else {
          const lianxi = runNpcLianxi(npc, advanced.state.day);
          if (lianxi !== null) {
            npc.qi = addQi(normalizeQi(npc.qi), lianxi.qiKey, lianxi.qiGain);
            events.push({
              id: lianxi.id,
              actorId: npc.id,
              title: lianxi.title,
              cultivationGain: 0,
              cultivation: cultivation.get(npc.id) ?? npc.cultivation,
            });
            remember(npc, advanced.state.day, lianxi.history);
            if (equipBestTechnique(npc)) {
              const name = findTechnique(npc.techniqueId ?? '')?.name ?? npc.techniqueId;
              remember(npc, advanced.state.day, `换上功法「${name}」。`);
            }
          }
        }
      }
      const gain = npc.pace * days;
      const next = (cultivation.get(npc.id) ?? npc.cultivation) + gain;
      cultivation.set(npc.id, next);
      remember(
        npc,
        advanced.state.day,
        `随世界走到第 ${weekOfDay(advanced.state.day)} 周，自行修行，修为 +${trimNumber(gain)}。`,
      );
    }
  }

  for (const npc of npcs) {
    npc.cultivation = cultivation.get(npc.id) ?? npc.cultivation;
  }

  return {
    clock: advanced.state,
    cultivation: cultivation.get(input.protagonistId) ?? input.protagonistCultivation,
    qi: protagonistQi,
    npcs,
    events,
  };
}
