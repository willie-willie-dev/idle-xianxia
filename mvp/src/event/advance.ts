/**
 * 主角开始推进一次历练时，同世跟着一起推。
 *
 * 两边各自先抽一条，这条只决定坐单人还是双人。
 * 同世抽到双人，只当作主角这一次的备选。
 * 主角和一名同境界、同阶位的同世都坐了双人，才再抽一条双人事件，两人一起演。
 * 对不上的双人选择作废，改抽一条单人。
 */

import { seedToIndex } from '../systems/rng.ts';
import type { Personality, Realm, WorldNpc } from '../types.ts';
import { chooseNpcIntent } from '../world/npc-decide.ts';
import { eventPool } from './catalog.ts';
import { pickEvent } from './picker.ts';
import type { EventPool } from './pool.ts';
import type { GameEvent } from './types.ts';

/** 这一拍同世已经排好的座位。结算时照这个演，不再重抽。 */
export interface NpcBeat {
  npcId: string;
  kind: 'solo' | 'join';
  event: GameEvent | null;
  /** 抽完座位之后的种子。单人结算再用它掷选项。 */
  seed: number;
}

export interface AdvancePlan {
  /** 主角这一次真正去演的事件。双人对上之后，这是再抽的那一条。 */
  event: GameEvent | null;
  seed: number;
  /** 和主角坐在一起的同世。没有就是单人。 */
  partnerId: string | null;
  beats: NpcBeat[];
}

export interface AdvanceInput {
  realm: Realm;
  stage: GameEvent['stage'];
  doneIds: readonly string[];
  dailyDone: Record<string, number>;
  day: number;
  seed: number;
  personality?: Personality;
  npcs: readonly WorldNpc[];
}

interface RollView {
  realm: Realm;
  stage: GameEvent['stage'];
  doneIds: readonly string[];
  dailyDone: Record<string, number>;
  day: number;
  seed: number;
  personality?: Personality;
}

function roll(
  view: RollView,
  seat: 'any' | 'solo' | 'duo',
  pool: EventPool,
): { event: GameEvent | null; nextSeed: number } {
  return pickEvent({ ...view, seat }, pool);
}

function soloBeat(npc: WorldNpc, view: RollView, pool: EventPool): NpcBeat {
  const solo = roll(view, 'solo', pool);
  return { npcId: npc.id, kind: 'solo', event: solo.event, seed: solo.nextSeed };
}

/**
 * 排一次主角推进。
 *
 * 同世里正在突破或打坐的人不参与座位，也不写进 `beats`，世界节拍仍按原选择走。
 */
export function planProtagonistAdvance(
  input: AdvanceInput,
  pool: EventPool = eventPool,
): AdvancePlan {
  const protagonist: RollView = {
    realm: input.realm,
    stage: input.stage,
    doneIds: input.doneIds,
    dailyDone: input.dailyDone,
    day: input.day,
    seed: input.seed,
    personality: input.personality,
  };
  const choice = roll(protagonist, 'any', pool);
  const beats: NpcBeat[] = [];
  const candidates: { npc: WorldNpc; seed: number }[] = [];

  for (const npc of input.npcs) {
    if (chooseNpcIntent(npc) !== 'lianxi') continue;
    const view: RollView = {
      realm: npc.realm,
      stage: npc.stage,
      doneIds: npc.doneIds ?? [],
      dailyDone: npc.dailyDone ?? {},
      day: input.day,
      seed: typeof npc.rngSeed === 'number' && Number.isFinite(npc.rngSeed)
        ? Math.trunc(npc.rngSeed)
        : 1,
      personality: npc.personality,
    };
    const rolled = roll(view, 'any', pool);
    const duo = rolled.event?.together === true
      && npc.realm === input.realm
      && npc.stage === input.stage;
    if (duo) {
      candidates.push({ npc, seed: rolled.nextSeed });
      continue;
    }
    if (rolled.event !== null && rolled.event.together !== true) {
      beats.push({
        npcId: npc.id,
        kind: 'solo',
        event: rolled.event,
        seed: rolled.nextSeed,
      });
      continue;
    }
    beats.push(soloBeat(npc, { ...view, seed: rolled.nextSeed }, pool));
  }

  const choseDuo = choice.event?.together === true;
  if (choseDuo && candidates.length > 0) {
    const chosen = candidates[seedToIndex(choice.nextSeed, candidates.length)];
    const shared = roll({ ...protagonist, seed: choice.nextSeed }, 'duo', pool);
    if (shared.event !== null && chosen !== undefined) {
      for (const candidate of candidates) {
        if (candidate.npc.id === chosen.npc.id) {
          beats.push({
            npcId: chosen.npc.id,
            kind: 'join',
            event: shared.event,
            seed: candidate.seed,
          });
        } else {
          beats.push(soloBeat(
            candidate.npc,
            npcView(candidate.npc, input.day, candidate.seed),
            pool,
          ));
        }
      }
      return {
        event: shared.event,
        seed: shared.nextSeed,
        partnerId: chosen.npc.id,
        beats,
      };
    }
    const solo = roll({ ...protagonist, seed: shared.nextSeed }, 'solo', pool);
    for (const candidate of candidates) {
      beats.push(soloBeat(
        candidate.npc,
        npcView(candidate.npc, input.day, candidate.seed),
        pool,
      ));
    }
    return { event: solo.event, seed: solo.nextSeed, partnerId: null, beats };
  }

  let event = choice.event;
  let seed = choice.nextSeed;
  if (choseDuo) {
    const solo = roll({ ...protagonist, seed }, 'solo', pool);
    event = solo.event;
    seed = solo.nextSeed;
  }
  for (const candidate of candidates) {
    beats.push(soloBeat(
      candidate.npc,
      npcView(candidate.npc, input.day, candidate.seed),
      pool,
    ));
  }
  return { event, seed, partnerId: null, beats };
}

function npcView(npc: WorldNpc, day: number, seed: number): RollView {
  return {
    realm: npc.realm,
    stage: npc.stage,
    doneIds: npc.doneIds ?? [],
    dailyDone: npc.dailyDone ?? {},
    day,
    seed,
    personality: npc.personality,
  };
}
