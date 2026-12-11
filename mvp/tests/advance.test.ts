import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMemoryApp } from '../src/app.ts';
import { planProtagonistAdvance } from '../src/event/advance.ts';
import { createEventPool, createEventSystem } from '../src/event/index.ts';
import type { GameEvent } from '../src/types.ts';
import { seedWorldNpcs } from '../src/world/roster.ts';

function seatEvent(id: string, together: boolean): GameEvent {
  return {
    id,
    kind: 'story',
    realm: '炼气',
    stage: '前期',
    together,
    location: '青林',
    title: id,
    text: '测试用的短事件。',
    options: [
      { text: '甲', outcome: '做成了', cultivationGain: 4 },
      { text: '乙', outcome: '也做成了', cultivationGain: 2 },
    ],
  };
}

const base = {
  realm: '炼气' as const,
  stage: '前期' as const,
  doneIds: [] as string[],
  dailyDone: {},
  day: 1,
  seed: 1,
};

test('只有双人事件时，同境界同阶位的同世入座，演的是再抽的那条', () => {
  const pair = seatEvent('pair', true);
  const npcs = seedWorldNpcs('hero');
  const plan = planProtagonistAdvance({ ...base, npcs }, createEventPool([pair]));
  assert.equal(plan.event?.id, 'pair');
  assert.equal(plan.event?.together, true);
  const partner = npcs.find((npc) => npc.id === plan.partnerId);
  assert.ok(partner);
  assert.equal(partner.realm, '炼气');
  assert.equal(partner.stage, '前期');
  const beat = plan.beats.find((item) => item.npcId === partner.id);
  assert.equal(beat?.kind, 'join');
  assert.equal(beat?.event?.id, 'pair');
  const later = npcs.find((npc) => npc.stage === '中期');
  assert.ok(later);
  assert.equal(plan.beats.find((item) => item.npcId === later.id)?.kind, 'solo');
});

test('主角坐单人时，同世的双人只是备选，不入座', () => {
  const solo = seatEvent('solo', false);
  const pair = seatEvent('pair', true);
  const npcs = seedWorldNpcs('hero').map((npc) => ({ ...npc, doneIds: ['solo'] }));
  const plan = planProtagonistAdvance(
    { ...base, doneIds: ['pair'], npcs },
    createEventPool([solo, pair]),
  );
  assert.equal(plan.partnerId, null);
  assert.equal(plan.event?.id, 'solo');
  assert.equal(plan.beats.some((beat) => beat.kind === 'join'), false);
  for (const beat of plan.beats) {
    assert.notEqual(beat.event?.together, true);
  }
});

test('主角坐双人但这一拍没有同世双人，就改演单人', () => {
  const solo = seatEvent('solo', false);
  const pair = seatEvent('pair', true);
  const npcs = seedWorldNpcs('hero').map((npc) => ({ ...npc, doneIds: ['pair'] }));
  const plan = planProtagonistAdvance(
    { ...base, doneIds: ['solo'], npcs },
    createEventPool([solo, pair]),
  );
  assert.equal(plan.partnerId, null);
  assert.equal(plan.event?.id, 'solo');
});

test('同一批输入排出来的座位不变', () => {
  const pool = createEventPool([seatEvent('solo', false), seatEvent('pair', true)]);
  const npcs = seedWorldNpcs('hero');
  const first = planProtagonistAdvance({ ...base, seed: 7, npcs }, pool);
  const second = planProtagonistAdvance({ ...base, seed: 7, npcs }, pool);
  assert.equal(first.event?.id, second.event?.id);
  assert.equal(first.partnerId, second.partnerId);
  assert.equal(first.seed, second.seed);
});

test('抽到的事件就是这次排好的座位，入座的人结算时不再自己历练', async () => {
  const pair = seatEvent('pair', true);
  const system = createEventSystem({ pool: createEventPool([pair]) });
  const app = createMemoryApp(system);
  const created = await app.create('沈青');
  const plan = planProtagonistAdvance(
    {
      realm: created.realm,
      stage: created.stage,
      doneIds: created.eventState.doneIds,
      dailyDone: created.dailyDone ?? {},
      day: created.time.day,
      seed: created.rngSeed,
      personality: created.personality,
      npcs: created.npcs,
    },
    system.pool,
  );
  const turn = await app.drawEvent();
  assert.equal(turn.event?.id, plan.event?.id);
  assert.equal(turn.partner?.id ?? null, plan.partnerId);
  assert.ok(turn.event);
  assert.ok(turn.partner);
  await app.resolveEvent(turn.event, 0);
  const after = app.current();
  assert.ok(after);
  const partner = after.npcs.find((npc) => npc.id === turn.partner?.id);
  assert.ok(partner);
  assert.ok(partner.history.some((entry) => entry.text.includes(`一同历练「${turn.event?.title}」`)));
  assert.equal(partner.history.some((entry) => entry.text.startsWith('历练')), false);
  assert.ok(partner.doneIds?.includes(turn.event.id));
  const others = after.npcs.filter((npc) => npc.id !== partner.id && npc.stage === partner.stage);
  for (const npc of others) {
    assert.equal(npc.history.some((entry) => entry.text.includes('一同历练')), false);
  }
});
