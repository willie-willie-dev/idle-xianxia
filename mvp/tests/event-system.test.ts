import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMemoryApp } from '../src/app.ts';
import {
  DAILY_COOLDOWN_DAYS,
  REALMS,
  REALM_STAGES,
  techniquesOfRealm,
} from '../src/data/balance.ts';
import { DAILY_EVENTS } from '../src/data/daily-events.ts';
import { EVENTS } from '../src/data/events.ts';
import { TOGETHER_EVENTS } from '../src/data/together-events.ts';
import { qiForEvent } from '../src/data/event-sites.ts';
import { findLocationByName, LOCATIONS } from '../src/data/locations.ts';
import { lianxiLogText } from '../src/event/lianxi-log.ts';
import { eventAdvanceDays, weekOfDay } from '../src/event/weeks.ts';
import {
  createEventPool,
  createEventSystem,
  eventPool,
  pickEvent,
} from '../src/event/index.ts';
import { applyOption } from '../src/event/resolver.ts';
import { nextSeed } from '../src/systems/rng.ts';

function lianqiIds(): string[] {
  return EVENTS.filter((event) => event.realm === '炼气').map((event) => event.id);
}

test('事件池索引：奇遇在前，日常接在后面，共 130 条且 id 唯一', () => {
  const system = createEventSystem();
  const all = system.list();
  const handbook = [...EVENTS, ...DAILY_EVENTS, ...TOGETHER_EVENTS];

  assert.equal(all.length, 130);
  assert.equal(system.pool.size, 130);
  assert.deepEqual(
    all.map((event) => event.id),
    handbook.map((event) => event.id),
  );
  assert.equal(new Set(all.map((event) => event.id)).size, all.length);
  assert.equal(system.byId('daily-lianqi-01')?.kind, 'daily');
  assert.equal(system.byId('daily-lianqi-01')?.stage, '前期');

  const expected: Record<(typeof REALMS)[number], number> = { 炼气: 44, 筑基: 43, 金丹: 43 };
  for (const realm of REALMS) {
    const bucket = system.pool.byRealm(realm);
    assert.equal(bucket.length, expected[realm], `${realm} 条数`);
    assert.ok(bucket.every((event) => event.realm === realm));
  }

  assert.equal(system.byId('lianqi-01')?.title, '山道拾遗');
  assert.equal(system.byId('no-such-event'), null);
});

test('池按境界 + doneIds 过滤，保持数据顺序', () => {
  const pool = createEventPool(EVENTS);
  const zhujiMid = EVENTS.filter(
    (event) => event.realm === '筑基' && event.stage === '中期',
  ).map((event) => event.id);
  const hidden = [zhujiMid[0], zhujiMid[2]];

  assert.deepEqual(
    pool
      .eligible({
        realm: '筑基',
        stage: '中期',
        doneIds: hidden,
      })
      .map((event) => event.id),
    zhujiMid.filter((id) => !hidden.includes(id)),
  );

  const done = lianqiIds();
  assert.deepEqual(
    pool.eligible({ realm: '炼气', stage: '前期', doneIds: done }),
    [],
  );
  const jindanEarly = EVENTS.filter(
    (event) => event.realm === '金丹' && event.stage === '前期',
  );
  assert.equal(
    pool.eligible({ realm: '金丹', stage: '前期' }).length,
    jindanEarly.length,
  );
  assert.equal(
    pool.eligible({ realm: '金丹', stage: '前期', doneIds: ['jindan-01'] }).length,
    jindanEarly.length - 1,
  );
});

test('pickEvent：同种子可复现，返回推进后的 nextSeed', () => {
  const input = {
    realm: '炼气' as const,
    stage: '前期' as const,
    doneIds: [] as string[],
    dailyDone: {},
    day: 1,
    seed: 1,
  };
  const a = pickEvent(input);
  const b = pickEvent({ ...input });

  assert.deepEqual(a, b);
  assert.equal(a.nextSeed, nextSeed(1));
  assert.equal(a.event?.realm, '炼气');
  assert.equal(a.event?.stage, '前期');
  assert.ok(lianqiIds().includes(a.event!.id));
});

test('pickEvent：doneIds 排除后，冷却中的日常仍能抽出，种子仍推进', () => {
  const stage = '前期' as const;
  const ids = EVENTS.filter(
    (event) => event.realm === '炼气' && event.stage === stage,
  ).map((event) => event.id);
  const done = ids.slice(0, -1);

  for (const seed of [1, 2, 3, 4, 5]) {
    const picked = pickEvent({
      realm: '炼气',
      stage,
      doneIds: done,
      dailyDone: {},
      day: 1,
      seed,
    });
    assert.equal(picked.event?.id, ids[ids.length - 1]);
  }

  const cooled: Record<string, number> = {};
  for (const event of eventPool.byKind({ realm: '炼气', stage, kind: 'daily' })) {
    cooled[event.id] = 1;
  }
  const empty = pickEvent({
    realm: '炼气',
    stage,
    doneIds: ids,
    dailyDone: cooled,
    day: 1,
    seed: 3,
  });
  assert.equal(empty.event?.realm, '炼气');
  assert.equal(empty.event?.stage, stage);
  assert.equal(empty.event?.kind, 'daily');
  assert.equal(empty.nextSeed, nextSeed(3));
});

test('createEventSystem.next：接受角色切片，本境界抽完仍返回日常', () => {
  const system = createEventSystem();

  const picked = system.next({
    realm: '炼气',
    stage: '前期',
    rngSeed: 1,
    eventState: { doneIds: [] },
    dailyDone: {},
    time: { day: 1 },
  });
  assert.equal(picked.event?.realm, '炼气');
  assert.equal(picked.event?.stage, '前期');
  assert.equal(picked.seed, nextSeed(1));

  const cooled: Record<string, number> = {};
  for (const event of eventPool.byKind({ realm: '炼气', stage: '前期', kind: 'daily' })) {
    cooled[event.id] = 1;
  }
  const exhausted = system.next({
    realm: '炼气',
    stage: '前期',
    rngSeed: 1,
    eventState: { doneIds: lianqiIds() },
    dailyDone: cooled,
    time: { day: 1 },
  });
  assert.equal(exhausted.event?.realm, '炼气');
  assert.equal(exhausted.event?.stage, '前期');
  assert.equal(exhausted.event?.kind, 'daily');
  assert.equal(exhausted.seed, nextSeed(1));

  // 没有 eventState 也能抽（默认候选全池）
  const bare = system.next({
    realm: '筑基',
    stage: '前期',
    rngSeed: 7,
    dailyDone: {},
    time: { day: 1 },
  });
  assert.equal(bare.event?.realm, '筑基');
  assert.equal(bare.event?.stage, '前期');
});

test('掉落表：带功法的选项只标本境，结算时从该境五本里抽', () => {
  const drops = eventPool.all().flatMap((event) =>
    event.options.flatMap((option, optionIndex) =>
      (option.grants ?? []).map((techniqueId) => ({
        event,
        eventId: event.id,
        optionIndex,
        techniqueId,
      })),
    ),
  );

  assert.deepEqual([...new Set(drops.map((drop) => drop.techniqueId))], ['@realm']);
  const realms = drops.map((drop) => drop.event.realm);
  for (const event of eventPool.all().filter((item) => item.realm === '炼气')) {
    for (const [index, option] of event.options.entries()) {
      assert.ok(
        (option.grants ?? []).includes('@realm'),
        `${event.id}[${index}] 炼气历练应掉本境功法`,
      );
    }
  }
  assert.equal(realms.filter((realm) => realm === '筑基').length, 2);
  assert.equal(realms.filter((realm) => realm === '金丹').length, 2);
  const lianqiDrops = drops.filter((drop) => drop.eventId === 'lianqi-01');
  assert.equal(lianqiDrops.length, 3);
  assert.equal(eventPool.byId('lianqi-01')?.kind, 'daily');

  const seen = new Map<string, Set<string>>();
  for (const realm of REALMS) seen.set(realm, new Set());
  for (let seed = 1; seed <= 80; seed += 1) {
    for (const drop of drops) {
      const outcome = applyOption({ cultivation: 0, rngSeed: seed }, drop.event, drop.optionIndex);
      assert.equal(outcome.grants.length, 1);
      const id = outcome.grants[0];
      const allowed = techniquesOfRealm(drop.event.realm).map((def) => def.id);
      assert.equal(allowed.includes(id), true, `${drop.eventId} 掉出了别境功法 ${id}`);
      seen.get(drop.event.realm)?.add(id);
    }
  }
  for (const realm of REALMS) {
    assert.equal(seen.get(realm)?.size, 5, `${realm} 的五本应都能被抽到`);
  }

  const bootstrap = lianqiDrops.find((drop) => drop.optionIndex === 0);
  const volcano = LOCATIONS.find((land) => land.id === 'volcano');
  assert.ok(volcano);
  const onVolcano = [...EVENTS, ...DAILY_EVENTS].filter((event) =>
    (event.sites ?? []).some((site) => site.land === 'volcano'),
  );
  assert.ok(onVolcano.length > 0);
  for (const event of onVolcano) {
    assert.equal(event.sites?.find((site) => site.land === 'volcano')?.qi, volcano.dominant);
  }
  const picked = pickEvent({
    realm: '炼气',
    stage: '前期',
    doneIds: [],
    dailyDone: {},
    day: 1,
    seed: 1,
  });
  assert.equal(picked.event?.realm, '炼气');
  const pickedLand = LOCATIONS.find((land) => land.name === picked.event?.location);
  assert.ok(pickedLand);
  assert.equal(qiForEvent(picked.event!), pickedLand.dominant);
  assert.equal(bootstrap?.optionIndex, 0);
});

test('历练抽到的事件自带灵地，灵气种类跟那块地走', async () => {
  const locations = new Set<string>();
  let firstId = '';
  for (let seed = 1; seed <= 8; seed += 1) {
    const app = createMemoryApp();
    await app.create('沈青');
    const character = app.current();
    assert.ok(character);
    character.rngSeed = seed;
    const drawn = await app.drawEvent();
    assert.ok(drawn.event);
    assert.ok(LOCATIONS.some((land) => land.name === drawn.event?.location));
    locations.add(drawn.event.location ?? '');
    if (seed === 1) firstId = drawn.event.id;
    const again = createMemoryApp();
    await again.create('沈青');
    const same = again.current();
    assert.ok(same);
    same.rngSeed = seed;
    const repeat = await again.drawEvent();
    assert.equal(repeat.event?.id, drawn.event.id);
    assert.equal(repeat.event?.location, drawn.event.location);
  }
  assert.ok(locations.size >= 2, '不同种子应送到不同灵地');
  assert.notEqual(firstId, '');

  const event = eventPool.byId('lianqi-01');
  assert.ok(event?.location);
  const land = LOCATIONS.find((item) => item.name === event.location);
  assert.ok(land);
  assert.equal(qiForEvent(event), land.dominant);
  const app = createMemoryApp();
  await app.create('沈青');
  const turn = await app.resolveEvent(event, 0);
  const gain = turn.outcome.cultivationGain;
  assert.ok(gain > 0);
  const qi = turn.character.qi;
  const others = (['metal', 'wood', 'water', 'fire', 'earth', 'void', 'chaos'] as const)
    .filter((key) => key !== land.dominant);
  for (const key of others) assert.equal(qi[key], 0, key);
  assert.equal(qi[land.dominant], gain);
  assert.equal(turn.character.cultivation, 0);
});

test('过了性格门槛的事件还在时，历练不会抽空', () => {
  const open = {
    id: 'open-01',
    kind: 'story',
    realm: '炼气' as const,
    stage: '前期' as const,
    title: '敞着的事',
    text: '这件事谁都能遇上。',
    sites: [{ land: 'earth-field', qi: 'earth' as const }],
    options: [{ text: '去做', outcome: '做完了，经脉里多了一丝温热。', cultivationGain: 1 }],
  };
  const closed = {
    id: 'yin-only',
    kind: 'daily',
    realm: '炼气' as const,
    stage: '前期' as const,
    title: '阴面的事',
    text: '这件事要阴面够了才进得去。',
    sites: [{ land: 'void-rift', qi: 'void' as const }],
    gate: { element: 'fire' as const, side: 'yin' as const, min: 5 },
    options: [{ text: '去做', outcome: '阴面的事做完了，经脉里多了一丝温热。', cultivationGain: 1 }],
  };
  const pool = createEventPool([closed, open]);
  const input = {
    realm: '炼气' as const,
    stage: '前期' as const,
    doneIds: [] as string[],
    dailyDone: {},
    day: 1,
    seed: 1,
  };
  assert.equal(pickEvent(input, pool).event?.id, 'open-01');
  const personality = {
    fire: { yang: 0, yin: 5 },
    water: { yang: 0, yin: 0 },
    wood: { yang: 0, yin: 0 },
    metal: { yang: 0, yin: 0 },
    earth: { yang: 0, yin: 0 },
  };
  assert.notEqual(pickEvent({ ...input, personality }, pool).event, null);
});

test('resolve：选项级 grants 产出，其它选项不带掉落', () => {
  const system = createEventSystem();

  const outcome = system.resolve({ cultivation: 20, rngSeed: 1 }, 'lianqi-01', 0);
  const lianqiIds = techniquesOfRealm('炼气').map((def) => def.id);
  assert.equal(outcome.grants.length, 1);
  assert.equal(lianqiIds.includes(outcome.grants[0]), true);
  assert.equal(outcome.cultivation, 28);
  assert.equal(outcome.cultivationGain, 8);
  assert.deepEqual(outcome.plotFlags, []);
  assert.equal(outcome.nextSeed, nextSeed(1));

  const other = system.resolve({ cultivation: 20, rngSeed: 1 }, 'lianqi-01', 1);
  assert.deepEqual(other.grants, outcome.grants);
  assert.deepEqual(other.plotFlags, ['藏玉简']);
});

test('resolve：未知事件 / 越界选项抛错', () => {
  const system = createEventSystem();

  assert.throws(
    () => system.resolve({ cultivation: 0, rngSeed: 1 }, 'no-such-event', 0),
    /未知事件/,
  );
  assert.throws(
    () => system.resolve({ cultivation: 0, rngSeed: 1 }, 'lianqi-01', 99),
    RangeError,
  );
});

test('app：resolve 后功法进背包、不进槽位；重复获得被忽略', async () => {
  const app = createMemoryApp();
  await app.create('沈青');

  const event = eventPool.byId('lianqi-01');
  assert.ok(event);
  assert.deepEqual(app.inventory(), []);
  assert.deepEqual(app.ownedTechniques(), []);

  const seed = app.current()?.rngSeed;
  const first = await app.resolveEvent(event, 0);
  const bookId = first.granted[0].techniqueId;
  assert.equal(first.granted.length, 1);
  assert.equal(techniquesOfRealm('炼气').some((def) => def.id === bookId), true);
  assert.equal(first.granted[0].fromEventId, 'lianqi-01');
  assert.equal(first.granted[0].kind, 'technique');
  assert.deepEqual(first.duplicates, []);
  assert.equal(app.inventory().length, 1);
  assert.equal(app.current()?.techniques[0], null, '掉落只进背包，不自动装备');
  assert.deepEqual(
    app.ownedTechniques().map((def) => def.id),
    [bookId],
  );

  const held = app.current();
  assert.ok(held);
  held.rngSeed = seed ?? held.rngSeed;
  const again = await app.resolveEvent(event, 0);
  assert.equal(again.granted.length, 0);
  assert.deepEqual(again.duplicates, [bookId]);
  assert.equal(app.inventory().length, 1);
});

test('createEventPool：重复事件 id 直接抛错', () => {
  assert.throws(
    () => createEventPool([EVENTS[0], EVENTS[0]]),
    /事件 id 重复/,
  );
});

test('createEventSystem：可注入自定义池', () => {
  const only = EVENTS[0];
  const pool = createEventPool([only]);
  const system = createEventSystem({ pool });

  assert.equal(system.list().length, 1);
  assert.equal(system.pool, pool);
  assert.equal(
    system.next({
      realm: '炼气',
      stage: '前期',
      rngSeed: 1,
      eventState: { doneIds: [only.id] },
      dailyDone: {},
      time: { day: 1 },
    }).event?.id,
    only.id,
  );
});

test('按境界分组：奇遇共 35 条，炼气 11 条，筑基和金丹各 12 条', () => {
  assert.equal(EVENTS.length, 35);

  const grouped = {
    炼气: EVENTS.filter((event) => event.realm === '炼气'),
    筑基: EVENTS.filter((event) => event.realm === '筑基'),
    金丹: EVENTS.filter((event) => event.realm === '金丹'),
  };
  const expected = { 炼气: 11, 筑基: 12, 金丹: 12 };

  for (const realm of REALMS) {
    const bucket = grouped[realm];
    assert.equal(bucket.length, expected[realm], `${realm} 条数`);
    assert.ok(bucket.every((event) => event.realm === realm));
    assert.ok(bucket.every((event) => event.text.length >= 100 && event.text.length <= 200));
  }
});

test('pickEvent：连续抽取不重复，结果 id 不在 doneIds 中', () => {
  for (let i = 0; i < 100; i += 1) {
    const realm = REALMS[i % REALMS.length];
    const stage = REALM_STAGES[i % REALM_STAGES.length];
    const ids = EVENTS.filter(
      (event) => event.realm === realm && event.stage === stage,
    ).map((event) => event.id);
    const doneIds = ids.slice(0, i % (ids.length + 1));
    const picked = pickEvent({
      realm,
      stage,
      doneIds,
      dailyDone: {},
      day: 1,
      seed: i + 1,
    });
    if (picked.event === null) continue;
    assert.equal(doneIds.includes(picked.event.id), false);
    assert.equal(picked.event.realm, realm);
    assert.equal(picked.event.stage, stage);
  }
});

test('九个阶位：炼气/筑基/金丹 × 前/中/后，每阶至少 2 条', () => {
  for (const realm of REALMS) {
    for (const stage of REALM_STAGES) {
      const count = EVENTS.filter(
        (event) => event.realm === realm && event.stage === stage,
      ).length;
      assert.ok(count >= 2, `${realm}·${stage} 应至少 2 条，实际 ${count}`);
    }
  }
});

test('pickEvent：给定境界与阶位只抽该阶事件', () => {
  for (const realm of REALMS) {
    for (const stage of REALM_STAGES) {
      const ids = EVENTS.filter(
        (event) => event.realm === realm && event.stage === stage,
      ).map((event) => event.id);
      for (let seed = 1; seed <= 50; seed += 1) {
        const picked = pickEvent({
          realm,
          stage,
          doneIds: [],
          dailyDone: {},
          day: 1,
          seed,
        });
        assert.notEqual(picked.event, null, `${realm}·${stage} seed=${seed}`);
        assert.equal(picked.event?.realm, realm);
        assert.equal(picked.event?.stage, stage);
        assert.equal(ids.includes(picked.event!.id), true);
      }
    }
  }
});

test('lianqi-01：日常，阶位为前期，三个选项都会掉一本本境功法', () => {
  const event = eventPool.byId('lianqi-01');
  assert.ok(event);
  assert.equal(event.kind, 'daily');
  assert.equal(event.stage, '前期');
  assert.equal(event.realm, '炼气');
  assert.ok(event.options.length > 0);
  for (const option of event.options) {
    assert.ok(
      (option.grants ?? []).includes('@realm'),
      `lianqi-01 选项「${option.text}」应掉本境功法`,
    );
  }
});

test('山道拾遗做完不进 doneIds，冷却结束后还能再遇到', async () => {
  const event = eventPool.byId('lianqi-01');
  assert.ok(event);
  const app = createMemoryApp();
  await app.create('沈青');
  const turn = await app.resolveEvent(event, 2);
  assert.equal(turn.character.eventState.doneIds.includes('lianqi-01'), false);
  const finishedOn = turn.character.dailyDone?.['lianqi-01'];
  assert.equal(typeof finishedOn, 'number');

  const stories = eventPool
    .byKind({ realm: '炼气', stage: '前期', kind: 'story' })
    .map((item) => item.id);
  const cooling = pickEvent({
    realm: '炼气',
    stage: '前期',
    doneIds: stories,
    dailyDone: { 'lianqi-01': finishedOn },
    day: finishedOn,
    seed: 1,
  });
  assert.notEqual(cooling.event?.id, 'lianqi-01');

  const others: Record<string, number> = { 'lianqi-01': finishedOn };
  for (const item of eventPool.byKind({ realm: '炼气', stage: '前期', kind: 'daily' })) {
    if (item.id !== 'lianqi-01') others[item.id] = finishedOn + DAILY_COOLDOWN_DAYS;
  }
  const again = pickEvent({
    realm: '炼气',
    stage: '前期',
    doneIds: stories,
    dailyDone: others,
    day: finishedOn + DAILY_COOLDOWN_DAYS,
    seed: 1,
  });
  assert.equal(again.event?.id, 'lianqi-01');
});

test('历练灵气完整留池，不自动转化', async () => {
  const event = eventPool.byId('lianqi-01');
  assert.ok(event);
  const qiKey = qiForEvent(event);
  assert.equal(qiKey, 'metal');

  const app = createMemoryApp();
  const bare = await app.create('沈青');
  bare.personality = undefined;
  const blocked = await app.resolveEvent(event, 0);
  assert.equal(blocked.outcome.cultivationGain, 8);
  assert.equal(blocked.character.cultivation, 0);
  assert.equal(blocked.character.qi[qiKey], 8);

  const equipped = createMemoryApp();
  const created = await equipped.create('青禾');
  created.personality = undefined;
  created.techniques = ['qingmu'];
  const turn = await equipped.resolveEvent(event, 0);
  const gain = turn.outcome.cultivationGain;
  assert.equal(gain, 8);
  assert.equal(turn.character.cultivation, 0);
  assert.equal(turn.character.qi[qiKey], gain);
  const line = lianxiLogText({
    title: event.title,
    landName: findLocationByName(event.location)?.name ?? '未知灵地',
    qiLabel: '金',
    qiGain: gain,
    flags: '',
    week: weekOfDay(turn.character.time.day),
  });
  assert.match(line, /历练「山道拾遗」/);
  assert.match(line, /金灵气 \+8/);
  assert.doesNotMatch(line, /自动转化/);
});

test('全部事件、全部选项都有 outcome，且 trim 后长度 ≥ 10', () => {
  for (const event of EVENTS) {
    for (const [index, option] of event.options.entries()) {
      assert.equal(typeof option.outcome, 'string', `${event.id}[${index}] 应有 outcome`);
      assert.ok(
        option.outcome.trim().length >= 10,
        `${event.id}[${index}] outcome trim 后长度应 ≥ 10`,
      );
    }
  }
});

test('同一事件内不同选项的 outcome 两两不同', () => {
  for (const event of EVENTS) {
    const outcomes = event.options.map((option) => option.outcome);
    assert.equal(
      new Set(outcomes).size,
      outcomes.length,
      `${event.id} 的选项 outcome 应两两不同`,
    );
  }
});

test('applyOption 返回的 optionText 等于选项 text、outcome 等于选项 outcome', () => {
  for (const event of EVENTS) {
    event.options.forEach((option, index) => {
      const result = applyOption({ cultivation: 0, rngSeed: 1 }, event, index);
      assert.equal(result.optionText, option.text, `${event.id}[${index}] optionText`);
      assert.equal(result.outcome, option.outcome, `${event.id}[${index}] outcome`);
    });
  }
});

test('lianqi-02 的 index 0 与 1 调用 applyOption，返回的 outcome 不同', () => {
  const event = EVENTS.find((entry) => entry.id === 'lianqi-02');
  assert.ok(event);
  const first = applyOption({ cultivation: 0, rngSeed: 1 }, event, 0);
  const second = applyOption({ cultivation: 0, rngSeed: 1 }, event, 1);
  assert.notEqual(first.outcome, second.outcome);
});

test('日常事件可复用：冷却中仍有事可做，day 4 冷却结束抽回原事件', () => {
  const id = 'daily-lianqi-01';
  const doneIds = EVENTS.filter(
    (event) => event.realm === '炼气' && event.stage === '前期',
  ).map((event) => event.id);
  const dailyDone: Record<string, number> = {};
  for (const event of eventPool.byKind({ realm: '炼气', stage: '前期', kind: 'daily' })) {
    dailyDone[event.id] = event.id === id ? 1 : 4;
  }
  const base = {
    realm: '炼气' as const,
    stage: '前期' as const,
    doneIds,
    dailyDone,
    seed: 1,
  };

  const during = pickEvent({ ...base, day: 2 });
  assert.notEqual(during.event, null);
  assert.equal(during.event?.kind, 'daily');

  const ready = pickEvent({ ...base, day: 4 });
  assert.equal(ready.event?.id, id);
  assert.equal(ready.event?.kind, 'daily');
});

test('奇遇优先：story 池还有未完成事件时，抽到的 event.kind 必为 story', () => {
  for (const realm of REALMS) {
    for (const stage of REALM_STAGES) {
      const storyIds = EVENTS.filter(
        (event) => event.realm === realm && event.stage === stage,
      ).map((event) => event.id);
      assert.ok(storyIds.length > 0, `${realm}·${stage} 应有奇遇`);
      for (const doneIds of [[], storyIds.slice(0, -1)] as const) {
        for (const seed of [1, 8, 42]) {
          const picked = pickEvent({
            realm,
            stage,
            doneIds,
            dailyDone: {},
            day: 1,
            seed,
          });
          assert.equal(
            picked.event?.kind,
            'story',
            `${realm}·${stage} seed=${seed}`,
          );
        }
      }
    }
  }
});

test('新类别只要把规则传进抽取，就能按自己的冷却进出池子', () => {
  const pool = createEventPool([
    {
      id: 'weekly-01',
      kind: 'weekly',
      realm: '炼气',
      stage: '前期',
      title: '周课',
      text: '每周一次的功课。',
      options: [
        {
          text: '去做',
          outcome: '做完了这一周的功课，经脉里多了一丝温热。',
          cultivationGain: 3,
        },
      ],
    },
    {
      id: 'filler-01',
      kind: 'story',
      realm: '炼气',
      stage: '前期',
      title: '旁事',
      text: '冷却中的周课让开时，仍有这件事可做。',
      options: [
        {
          text: '去做',
          outcome: '旁事做完了，经脉里多了一丝温热。',
          cultivationGain: 1,
        },
      ],
    },
  ]);
  const kinds = [
    { kind: 'weekly', priority: 0, completion: 'cooldown' as const, cooldownDays: 7 },
    { kind: 'story', priority: 1, completion: 'permanent' as const },
  ];
  const input = {
    realm: '炼气' as const,
    stage: '前期' as const,
    doneIds: [] as string[],
    seed: 1,
  };
  assert.equal(
    pickEvent({ ...input, dailyDone: {}, day: 1 }, pool, kinds).event?.id,
    'weekly-01',
  );
  assert.equal(
    pickEvent({ ...input, dailyDone: { 'weekly-01': 1 }, day: 3 }, pool, kinds).event?.id,
    'filler-01',
  );
  assert.equal(
    pickEvent({ ...input, dailyDone: { 'weekly-01': 1 }, day: 8 }, pool, kinds).event?.id,
    'weekly-01',
  );
  const exhausted = pickEvent(
    { ...input, doneIds: ['filler-01'], dailyDone: { 'weekly-01': 1 }, day: 3 },
    pool,
    kinds,
  );
  assert.notEqual(exhausted.event, null);
});

test('阴面门槛：九个阶位各一条阴面日常，其余历练没有逐条门槛', () => {
  const all = eventPool.all();
  const yin = all.filter((event) => event.id.startsWith('yin-tier-'));
  const rest = all.filter((event) => !event.id.startsWith('yin-tier-'));
  assert.equal(yin.length, 9);
  assert.equal(rest.some((event) => event.gate !== undefined), false);
  assert.equal(
    yin.every((event) => event.gate?.side === 'yin' && event.gate.min === 1),
    true,
  );
  const sample = yin.find((event) => event.id === 'yin-tier-lianqi-1-01');
  assert.ok(sample?.gate);
  const pool = createEventPool([sample]);
  const kinds = [{ kind: 'daily', priority: 1, completion: 'cooldown' as const, cooldownDays: 3 }];
  const base = {
    realm: '炼气' as const,
    stage: '前期' as const,
    doneIds: [] as string[],
    dailyDone: {},
    day: 1,
    seed: 1,
  };
  assert.equal(pickEvent(base, pool, kinds).event, null);
  const personality = {
    fire: { yang: 0, yin: sample.gate.min },
    water: { yang: 0, yin: 0 },
    wood: { yang: 0, yin: 0 },
    metal: { yang: 0, yin: 0 },
    earth: { yang: 0, yin: 0 },
  };
  assert.equal(pickEvent({ ...base, personality }, pool, kinds).event?.id, sample.id);
});
