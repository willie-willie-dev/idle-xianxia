import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMemoryApp } from '../src/app.ts';
import {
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

test('事件池索引：单人奇遇在前，多人接在后面，id 唯一', () => {
  const system = createEventSystem();
  const all = system.list();
  const handbook = [...EVENTS, ...DAILY_EVENTS, ...TOGETHER_EVENTS];

  assert.equal(all.length, handbook.length);
  assert.equal(system.pool.size, handbook.length);
  assert.equal(DAILY_EVENTS.length, 0);
  assert.deepEqual(
    all.map((event) => event.id),
    handbook.map((event) => event.id),
  );
  assert.equal(new Set(all.map((event) => event.id)).size, all.length);
  assert.equal(EVENTS.length, TOGETHER_EVENTS.length);
  assert.ok(EVENTS.length > 0);

  for (const realm of REALMS) {
    const bucket = system.pool.byRealm(realm);
    const expected = handbook.filter((event) => event.realm === realm).length;
    assert.equal(bucket.length, expected, `${realm} 条数`);
    assert.ok(bucket.every((event) => event.realm === realm));
  }

  assert.equal(system.byId('world-lianqi-qian-solo-mogen')?.together, false);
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
    pool.eligible({ realm: '金丹', stage: '前期', doneIds: [jindanEarly[0]?.id ?? ''] }).length,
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
  assert.equal(empty.event?.kind, 'story');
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
  assert.equal(exhausted.event?.kind, 'story');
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
  for (const event of eventPool.all().filter((item) => item.realm === '炼气')) {
    for (const [index, option] of event.options.entries()) {
      assert.ok(
        (option.grants ?? []).includes('@realm'),
        `${event.id}[${index}] 炼气历练应掉本境功法`,
      );
    }
  }
  const grantEvents = (realm: string) =>
    new Set(drops.filter((drop) => drop.event.realm === realm).map((drop) => drop.eventId));
  assert.equal(grantEvents('筑基').size, 2);
  assert.equal(grantEvents('金丹').size, 2);
  const lianqiDrops = drops.filter((drop) => drop.eventId === 'world-lianqi-qian-solo-mogen');
  assert.equal(lianqiDrops.length, eventPool.byId('world-lianqi-qian-solo-mogen')?.options.length);
  assert.equal(eventPool.byId('world-lianqi-qian-solo-mogen')?.kind, 'story');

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
    character.npcs?.forEach((npc, index) => {
      npc.rngSeed = 1000 + index;
    });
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
    same.npcs?.forEach((npc, index) => {
      npc.rngSeed = 1000 + index;
    });
    const repeat = await again.drawEvent();
    assert.equal(repeat.event?.id, drawn.event.id);
    assert.equal(repeat.event?.location, drawn.event.location);
  }
  assert.ok(locations.size >= 2, '不同种子应送到不同灵地');
  assert.notEqual(firstId, '');

  const event = eventPool.byId('world-lianqi-qian-solo-mogen');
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

test('resolve：选项级 grants 产出，越界选项抛错', () => {
  const system = createEventSystem();

  const outcome = system.resolve({ cultivation: 20, rngSeed: 1 }, 'world-lianqi-qian-solo-mogen', 0);
  const lianqiIds = techniquesOfRealm('炼气').map((def) => def.id);
  assert.equal(outcome.grants.length, 1);
  assert.equal(lianqiIds.includes(outcome.grants[0]), true);
  assert.equal(outcome.cultivation, 30);
  assert.equal(outcome.cultivationGain, 10);
  assert.deepEqual(outcome.plotFlags, []);
  assert.equal(outcome.nextSeed, nextSeed(1));
  assert.throws(
    () => system.resolve({ cultivation: 20, rngSeed: 1 }, 'world-lianqi-qian-solo-mogen', 5),
    RangeError,
  );
});

test('resolve：未知事件 / 越界选项抛错', () => {
  const system = createEventSystem();

  assert.throws(
    () => system.resolve({ cultivation: 0, rngSeed: 1 }, 'no-such-event', 0),
    /未知事件/,
  );
  assert.throws(
    () => system.resolve({ cultivation: 0, rngSeed: 1 }, 'world-lianqi-qian-solo-mogen', 99),
    RangeError,
  );
});

test('app：resolve 后功法进背包、不进槽位；重复获得被忽略', async () => {
  const app = createMemoryApp();
  await app.create('沈青');

  const event = eventPool.byId('world-lianqi-qian-solo-mogen');
  assert.ok(event);
  assert.deepEqual(app.inventory(), []);
  assert.deepEqual(app.ownedTechniques(), []);

  const seed = app.current()?.rngSeed;
  const first = await app.resolveEvent(event, 0);
  const bookId = first.granted[0].techniqueId;
  assert.equal(first.granted.length, 1);
  assert.equal(techniquesOfRealm('炼气').some((def) => def.id === bookId), true);
  assert.equal(first.granted[0].fromEventId, 'world-lianqi-qian-solo-mogen');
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

test('按境界分组：单人奇遇每境都有，正文写满', () => {
  assert.equal(EVENTS.length, TOGETHER_EVENTS.length);
  assert.ok(EVENTS.length > 0);

  for (const realm of REALMS) {
    const bucket = EVENTS.filter((event) => event.realm === realm);
    assert.ok(bucket.length > 0, `${realm} 条数`);
    assert.ok(bucket.every((event) => event.realm === realm));
    assert.ok(bucket.every((event) => event.text.length >= 100));
    for (const stage of REALM_STAGES) {
      assert.ok(bucket.some((event) => event.stage === stage), `${realm}${stage}`);
    }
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
    const exhausted = ids.length > 0 && ids.every((id) => doneIds.includes(id));
    if (!exhausted) assert.equal(doneIds.includes(picked.event.id), false);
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

test('炼气前期单人奇遇会掉一本本境功法', () => {
  const event = eventPool.byId('world-lianqi-qian-solo-mogen');
  assert.ok(event);
  assert.equal(event.kind, 'story');
  assert.equal(event.stage, '前期');
  assert.equal(event.realm, '炼气');
  assert.ok(event.options.length > 0);
  for (const option of event.options) {
    assert.ok(
      (option.grants ?? []).includes('@realm'),
      `${event.id} 选项「${option.text}」应掉本境功法`,
    );
  }
});

test('单人奇遇做完记入 doneIds，本阶还有别的奇遇时不再抽到它', async () => {
  const event = eventPool.byId('world-lianqi-qian-solo-mogen');
  assert.ok(event);
  const app = createMemoryApp();
  await app.create('沈青');
  const turn = await app.resolveEvent(event, 0);
  assert.equal(turn.character.eventState.doneIds.includes(event.id), true);

  const picked = pickEvent({
    realm: '炼气',
    stage: '前期',
    doneIds: [event.id],
    dailyDone: {},
    day: 1,
    seed: 1,
  });
  assert.notEqual(picked.event?.id, event.id);
  assert.equal(picked.event?.kind, 'story');
  assert.equal(picked.event?.stage, '前期');
});

test('历练灵气完整留池，不自动转化', async () => {
  const event = eventPool.byId('world-lianqi-qian-solo-mogen');
  assert.ok(event);
  const qiKey = qiForEvent(event);
  const qiLand = findLocationByName(event.location);
  assert.ok(qiLand);
  assert.equal(qiKey, qiLand.dominant);

  const app = createMemoryApp();
  const bare = await app.create('沈青');
  bare.personality = undefined;
  const blocked = await app.resolveEvent(event, 0);
  assert.equal(blocked.outcome.cultivationGain, 10);
  assert.equal(blocked.character.cultivation, 0);
  assert.equal(blocked.character.qi[qiKey], 10);

  const equipped = createMemoryApp();
  const created = await equipped.create('青禾');
  created.personality = undefined;
  created.techniques = ['qingmu'];
  const turn = await equipped.resolveEvent(event, 0);
  const gain = turn.outcome.cultivationGain;
  assert.equal(gain, 10);
  assert.equal(turn.character.cultivation, 0);
  assert.equal(turn.character.qi[qiKey], gain);
  const line = lianxiLogText({
    title: event.title,
    landName: findLocationByName(event.location)?.name ?? '未知灵地',
    qiLabel: '木',
    qiGain: gain,
    flags: '',
    week: weekOfDay(turn.character.time.day),
  });
  assert.match(line, /历练「井栏的墨根止渴藤·滴水」/);
  assert.match(line, /木灵气 \+10/);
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

test('两条奇遇的结果交代各不相同', () => {
  const firstEvent = EVENTS.find((entry) => entry.realm === '炼气');
  const secondEvent = EVENTS.find((entry) => entry.realm === '金丹');
  assert.ok(firstEvent);
  assert.ok(secondEvent);
  const first = applyOption({ cultivation: 0, rngSeed: 1 }, firstEvent, 0);
  const second = applyOption({ cultivation: 0, rngSeed: 1 }, secondEvent, 0);
  assert.notEqual(first.outcome, second.outcome);
});

test('这版事件池没有日常，抽空单人奇遇后仍回落到本阶奇遇', () => {
  assert.equal(DAILY_EVENTS.length, 0);
  const doneIds = EVENTS.filter(
    (event) => event.realm === '炼气' && event.stage === '前期',
  ).map((event) => event.id);
  const picked = pickEvent({
    realm: '炼气',
    stage: '前期',
    doneIds,
    dailyDone: {},
    day: 1,
    seed: 1,
  });
  assert.equal(picked.event?.kind, 'story');
  assert.equal(picked.event?.realm, '炼气');
  assert.equal(picked.event?.stage, '前期');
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

test('这版事件池没有逐条性格门槛', () => {
  assert.equal(eventPool.all().some((event) => event.gate !== undefined), false);
});
