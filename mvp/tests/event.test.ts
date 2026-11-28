import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readFileSync } from 'node:fs';

import { createMemoryApp } from '../src/app.ts';

import { DEFAULT_EVENT_GAIN, REALMS, REALM_STAGES } from '../src/data/balance.ts';
import { DAILY_EVENTS } from '../src/data/daily-events.ts';
import { EVENTS } from '../src/data/events.ts';
import { LOCATIONS } from '../src/data/locations.ts';
import { eventAdvanceDays, eventWeeks } from '../src/event/weeks.ts';
import {
  accompanyingCultivators,
  applyOption,
  createEventPool,
  createEventSystem,
  eligibleEvents,
  eventPool,
  pickEvent,
} from '../src/systems/event.ts';
import { nextSeed } from '../src/systems/rng.ts';
import type { GameEvent, Realm, RealmStage } from '../src/types.ts';

const SEED = 1;
/** seed=1 推进后的种子，已验算。 */
const SEED_AFTER_1 = 1015568748;

function idsOf(realm: Realm, stage?: RealmStage): string[] {
  return EVENTS.filter(
    (event) => event.realm === realm && (stage === undefined || event.stage === stage),
  ).map((event) => event.id);
}

test('事件池结构：35 条奇遇，正文 100–200 字，id 唯一，2–3 个选项', () => {
  assert.equal(EVENTS.length, 35);
  assert.equal(idsOf('炼气').length, 11);
  assert.equal(idsOf('筑基').length, 12);
  assert.equal(idsOf('金丹').length, 12);
  const ids = EVENTS.map((event) => event.id);
  assert.equal(new Set(ids).size, 35);
  const pickup = eventPool.byId('lianqi-01');
  assert.equal(pickup?.kind, 'daily');
  assert.equal(EVENTS.some((event) => event.id === 'lianqi-01'), false);
  assert.equal(DAILY_EVENTS.some((event) => event.id === 'lianqi-01'), true);

  for (const event of EVENTS) {
    assert.ok(
      (REALM_STAGES as readonly string[]).includes(event.stage),
      `${event.id} 阶位无效：${event.stage}`,
    );
    assert.ok(event.title.length > 0, `${event.id} 缺标题`);
    assert.ok(
      event.text.length >= 100 && event.text.length <= 200,
      `${event.id} 正文 ${event.text.length} 字，应在 100–200`,
    );
    assert.ok(
      event.options.length >= 2 && event.options.length <= 3,
      `${event.id} 选项数应为 2–3，实际 ${event.options.length}`,
    );
    for (const option of event.options) {
      assert.ok(option.text.length > 0, `${event.id} 有选项缺文案`);
      assert.ok(
        option.cultivationGain !== undefined || option.plotFlag !== undefined,
        `${event.id} 有选项既无修为也无剧情标记（空结算）`,
      );
    }
  }
});

test('每条历练的周数只在 1、2、3，推进天数是自己的周数乘 7', () => {
  const seen = new Set<number>();
  for (const event of [...EVENTS, ...DAILY_EVENTS]) {
    const weeks = eventWeeks(event);
    assert.equal(event.weeks, weeks, event.id);
    assert.ok(weeks === 1 || weeks === 2 || weeks === 3, event.id);
    assert.equal(eventAdvanceDays(event), weeks * 7, event.id);
    seen.add(weeks);
  }
  assert.deepEqual([...seen].sort(), [1, 2, 3]);
});

test('历练从全部灵地的事件里抽，地点写在事件上', () => {
  const stage = '前期' as const;
  const all = eventPool.byRealmStage('炼气', stage);
  const names = new Set(all.map((event) => event.location));
  for (const land of LOCATIONS) {
    assert.equal(names.has(land.name), true, `${land.name} 的事件应在本阶池里`);
  }

  const target = all.find((event) => event.location === '空寂');
  assert.ok(target, '空寂上应有一条可抽的事件');
  const doneIds = all.filter((event) => event.kind === 'story').map((event) => event.id);
  const dailyDone: Record<string, number> = {};
  for (const event of all) {
    if (event.kind === 'daily' && event.id !== target.id) dailyDone[event.id] = 1;
  }
  const picked = pickEvent({
    realm: '炼气',
    stage,
    doneIds,
    dailyDone,
    day: 1,
    seed: 1,
  });
  assert.equal(picked.event?.id, target.id);
  assert.equal(picked.event?.location, '空寂');

  const ui = readFileSync(new URL('../src/ui/render.ts', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(ui.includes('location-select'), false);
  assert.equal(page.includes('location-select'), false);
});

test('本阶还有过性格门槛的事件时，历练不返回空', () => {
  for (const realm of REALMS) {
    for (const stage of REALM_STAGES) {
      const picked = pickEvent({
        realm,
        stage,
        doneIds: [],
        dailyDone: {},
        day: 1,
        seed: 1,
      });
      assert.notEqual(picked.event, null, `${realm}·${stage}`);
    }
  }

  const source = readFileSync(new URL('../src/ui/render.ts', import.meta.url), 'utf8');
  assert.equal(source.includes('已没有可历练的事'), false);
});

test('pickEvent：只抽当前境界与阶位的事件', () => {
  for (const realm of REALMS) {
    for (const stage of REALM_STAGES) {
      for (const seed of [1, 7, 42, 12345, 999999]) {
        const { event } = pickEvent({
          realm,
          stage,
          doneIds: [],
          dailyDone: {},
          day: 1,
          seed,
        });
        assert.notEqual(event, null, `${realm}·${stage} seed=${seed}`);
        assert.equal(event?.realm, realm);
        assert.equal(event?.stage, stage);
        assert.ok(idsOf(realm, stage).includes(event!.id));
      }
    }
  }
});

test('pickEvent：抽不到 doneIds 里已有的事件', () => {
  const stage = '前期' as const;
  const lianqiIds = idsOf('炼气', stage);
  const done = lianqiIds.slice(0, -1);
  const last = lianqiIds[lianqiIds.length - 1];

  for (const seed of [1, 2, 3, 4, 5]) {
    const { event } = pickEvent({
      realm: '炼气',
      stage,
      doneIds: done,
      dailyDone: {},
      day: 1,
      seed,
    });
    assert.equal(event?.id, last);
  }

  // 本阶奇遇已完成、日常仍在冷却时，仍抽一条日常，不返回空。
  const cooled: Record<string, number> = {};
  for (const event of eventPool.byKind({ realm: '炼气', stage, kind: 'daily' })) {
    cooled[event.id] = 1;
  }
  const empty = pickEvent({
    realm: '炼气',
    stage,
    doneIds: lianqiIds,
    dailyDone: cooled,
    day: 1,
    seed: 3,
  });
  assert.equal(empty.event?.kind, 'daily');
  assert.equal(empty.event?.realm, '炼气');
  assert.equal(empty.nextSeed, nextSeed(3));
});

test('pickEvent：本境界候选耗尽时仍抽到日常，其它境界不受影响', () => {
  const done = idsOf('炼气');
  const cooled: Record<string, number> = {};
  for (const stage of REALM_STAGES) {
    for (const item of eventPool.byKind({ realm: '炼气', stage, kind: 'daily' })) {
      cooled[item.id] = 1;
    }
  }
  const { event } = pickEvent({
    realm: '炼气',
    stage: '前期',
    doneIds: done,
    dailyDone: cooled,
    day: 1,
    seed: SEED,
  });
  assert.equal(event?.realm, '炼气');
  assert.equal(event?.kind, 'daily');
  const still = pickEvent({
    realm: '筑基',
    stage: '前期',
    doneIds: done,
    dailyDone: {},
    day: 1,
    seed: SEED,
  });
  assert.equal(still.event?.realm, '筑基');
  assert.equal(still.event?.stage, '前期');
});

test('pickEvent：同种子可复现，不同种子会换一条', () => {
  const input = {
    realm: '炼气' as const,
    stage: '前期' as const,
    doneIds: [] as string[],
    dailyDone: {},
    day: 1,
    seed: SEED,
  };
  assert.deepEqual(pickEvent(input), pickEvent(input));

  const a = pickEvent({
    realm: '炼气',
    stage: '前期',
    doneIds: [],
    dailyDone: {},
    day: 1,
    seed: 1,
  });
  const b = pickEvent({
    realm: '炼气',
    stage: '前期',
    doneIds: [],
    dailyDone: {},
    day: 1,
    seed: 2,
  });
  assert.notEqual(a.event?.id, b.event?.id);
  assert.equal(a.event?.stage, '前期');
  assert.equal(b.event?.stage, '前期');
  assert.equal(a.nextSeed, SEED_AFTER_1);
  assert.equal(b.nextSeed, nextSeed(2));
});

test('eligibleEvents：过滤境界、阶位 + 已完成，保持池内顺序', () => {
  const zhujiMid = eventPool.byRealmStage('筑基', '中期').map((event) => event.id);
  const hidden = [zhujiMid[0], zhujiMid[2]];
  const pool = eligibleEvents('筑基', '中期', hidden);
  assert.deepEqual(
    pool.map((event) => event.id),
    eventPool
      .byRealmStage('筑基', '中期')
      .filter((event) => !hidden.includes(event.id))
      .map((event) => event.id),
  );
  assert.ok(pool.some((event) => event.kind === 'daily'));
  assert.ok(pool.every((event) => event.realm === '筑基' && event.stage === '中期'));
  const lianqiEarly = eventPool.byRealmStage('炼气', '前期').map((event) => event.id);
  assert.deepEqual(eligibleEvents('炼气', '前期', lianqiEarly), []);
  const opened = eligibleEvents('炼气', '前期', [], eventPool).map((event) => event.id);
  assert.deepEqual(opened.slice(0, idsOf('炼气', '前期').length), idsOf('炼气', '前期'));
  assert.ok(opened.includes('daily-lianqi-01'));
});

test('applyOption：每个选项都有非空回报（修为 > 0 或剧情标记）', () => {
  for (const event of EVENTS) {
    event.options.forEach((option, index) => {
      const outcome = applyOption({ cultivation: 20, rngSeed: SEED }, event, index);
      assert.ok(
        outcome.cultivationGain > 0 || outcome.plotFlags.length > 0,
        `${event.id} 第 ${index} 个选项回报为空`,
      );
      assert.equal(outcome.cultivation, 20 + outcome.cultivationGain);
      assert.equal(outcome.nextSeed, SEED_AFTER_1);
      assert.deepEqual(
        outcome.plotFlags,
        option.plotFlag === undefined ? [] : [option.plotFlag],
      );
      if (option.cultivationGain !== undefined) {
        assert.equal(outcome.cultivationGain, option.cultivationGain);
      }
    });
  }
});

test('applyOption：没写修为的选项给兜底增量（不空结算）', () => {
  const synthetic: GameEvent = {
    id: 'test-empty',
    realm: '炼气',
    stage: '前期',
    title: '空选项',
    text: '只给剧情标记，不给修为。',
    options: [{ text: '记下这件事', plotFlag: '只留名' }],
  };
  const outcome = applyOption({ cultivation: 0, rngSeed: 7 }, synthetic, 0);
  assert.equal(outcome.cultivationGain, DEFAULT_EVENT_GAIN);
  assert.deepEqual(outcome.plotFlags, ['只留名']);
  assert.equal(outcome.nextSeed, nextSeed(7));
});

test('applyOption：修为累加、种子推进，越界选项抛错', () => {
  const event = EVENTS[0];
  const outcome = applyOption({ cultivation: 12.5, rngSeed: SEED }, event, 0);
  assert.equal(outcome.cultivation, 12.5 + outcome.cultivationGain);
  assert.equal(outcome.nextSeed, SEED_AFTER_1);

  assert.throws(
    () => applyOption({ cultivation: 0, rngSeed: SEED }, event, event.options.length),
    RangeError,
  );
  assert.throws(() => applyOption({ cultivation: 0, rngSeed: SEED }, event, -1), RangeError);
});

test('事件循环可跑：把炼气奇遇抽空', () => {
  let seed = 1;
  const doneIds: string[] = [];
  // 日常压在冷却里，这条只把奇遇抽空。
  const dailyDone: Record<string, number> = {};
  for (const stage of REALM_STAGES) {
    for (const item of eventPool.byKind({ realm: '炼气', stage, kind: 'daily' })) {
      dailyDone[item.id] = 1;
    }
  }
  for (const stage of REALM_STAGES) {
    const count = idsOf('炼气', stage).length;
    for (let i = 0; i < count; i += 1) {
      const picked = pickEvent({ realm: '炼气', stage, doneIds, dailyDone, day: 1, seed });
      assert.notEqual(picked.event, null);
      assert.equal(picked.event?.realm, '炼气');
      assert.equal(picked.event?.stage, stage);
      const outcome = applyOption(
        { cultivation: 0, rngSeed: picked.nextSeed },
        picked.event!,
        0,
      );
      assert.ok(outcome.cultivationGain > 0);
      doneIds.push(picked.event!.id);
      seed = outcome.nextSeed;
    }
    const again = pickEvent({ realm: '炼气', stage, doneIds, dailyDone, day: 1, seed }).event;
    assert.equal(again?.kind, 'daily');
    assert.equal(again?.realm, '炼气');
    assert.equal(again?.stage, stage);
  }
  assert.equal(doneIds.length, idsOf('炼气').length);
  assert.equal(new Set(doneIds).size, idsOf('炼气').length);
});

function companyEvent(id: string, together: boolean): GameEvent {
  return {
    id,
    kind: 'daily',
    realm: '炼气',
    stage: '前期',
    together,
    title: id,
    text: '测试用的短事件。',
    options: [
      { text: '甲', outcome: '做成了', cultivationGain: 4 },
      { text: '乙', outcome: '也做成了', cultivationGain: 2 },
    ],
  };
}

test('多人历练：每个境界都有，没有同境界同阶位的人就换一条', () => {
  const file = new URL('../../tools/event-gen/out/together-30.json', import.meta.url);
  const generated = JSON.parse(readFileSync(file, 'utf8')) as GameEvent[];
  assert.equal(generated.length, 30);
  for (const realm of ['炼气', '筑基', '金丹'] as const) {
    assert.ok(generated.some((event) => event.realm === realm && event.together === true));
  }
  for (const event of generated) {
    assert.equal(event.together, true);
    assert.ok(['前期', '中期', '后期'].includes(event.stage));
  }

  const input = {
    realm: '炼气' as const,
    stage: '前期' as const,
    doneIds: [] as string[],
    dailyDone: {},
    day: 1,
    seed: 1,
  };
  const mixed = createEventPool([companyEvent('solo', false), companyEvent('pair', true)]);
  for (let seed = 1; seed <= 12; seed += 1) {
    const picked = pickEvent({ ...input, seed }, mixed);
    assert.equal(picked.event?.id, 'solo');
  }
  assert.equal(pickEvent(input, createEventPool([companyEvent('pair', true)])).event, null);
  const joined = pickEvent(
    { ...input, companions: [{ realm: '炼气', stage: '前期' }] },
    createEventPool([companyEvent('pair', true)]),
  );
  assert.equal(joined.event?.together, true);
  const wrongStage = pickEvent(
    { ...input, companions: [{ realm: '炼气', stage: '中期' }] },
    createEventPool([companyEvent('pair', true)]),
  );
  assert.equal(wrongStage.event, null);
});

test('游戏页抽取传入同世，多人历练能抽到，并点出同行的人', async () => {
  const pair = companyEvent('pair', true);
  const system = createEventSystem({ pool: createEventPool([pair]) });
  const view = {
    realm: '炼气' as const,
    stage: '前期' as const,
    rngSeed: 1,
    time: { day: 1 },
  };
  assert.equal(system.next(view).event, null);
  assert.equal(
    system.next({
      ...view,
      companions: [{ realm: '炼气', stage: '前期', name: '青禾' }],
    }).event?.id,
    'pair',
  );
  assert.deepEqual(
    accompanyingCultivators(pair, [
      { name: '青禾', realm: '炼气', stage: '前期' },
      { name: '晚照', realm: '炼气', stage: '中期' },
    ]),
    ['青禾'],
  );

  const app = createMemoryApp(system);
  const created = await app.create('沈青');
  const turn = await app.drawEvent();
  assert.equal(turn.event?.id, 'pair');
  const names = accompanyingCultivators(turn.event!, created.npcs);
  assert.ok(names.length >= 1);
  const later = created.npcs.find((npc) => npc.stage === '中期');
  assert.ok(later);
  assert.equal(names.includes(later.name), false);

  const ui = readFileSync(new URL('../src/ui/render.ts', import.meta.url), 'utf8');
  assert.match(ui, /accompanyingCultivators\(event, state\.character\?\.npcs\)/);
  assert.match(ui, /同行/);
});
