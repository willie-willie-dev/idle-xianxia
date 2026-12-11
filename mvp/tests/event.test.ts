import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readFileSync } from 'node:fs';

import { createMemoryApp } from '../src/app.ts';

import { DEFAULT_EVENT_GAIN, REALMS, REALM_STAGES } from '../src/data/balance.ts';
import { DAILY_EVENTS } from '../src/data/daily-events.ts';
import { EVENTS } from '../src/data/events.ts';
import { TOGETHER_EVENTS } from '../src/data/together-events.ts';
import { PLAYABLE_LOCATIONS } from '../src/data/locations.ts';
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
import { qiForEvent } from '../src/data/event-sites.ts';
import { fillNpcSlot, NPC_SLOT } from '../src/event/npc-slot.ts';
import rosterFile from '../../tools/world-gen/npcs.json' with { type: 'json' };
import { sceneArtUrl, sceneKeyForQi } from '../src/ui/scene-stage.ts';
import type { GameEvent, Realm, RealmStage } from '../src/types.ts';

test('每条历练的灵地都对上现成的事件图', () => {
  for (const event of [...EVENTS, ...DAILY_EVENTS, ...TOGETHER_EVENTS]) {
    const key = sceneKeyForQi(qiForEvent(event));
    const url = sceneArtUrl(key);
    assert.ok(url.includes(`scene-${key}.jpg`), `${event.id} 应使用 scene-${key}.jpg`);
  }
});

const SEED = 1;
/** seed=1 推进后的种子，已验算。 */
const SEED_AFTER_1 = 1015568748;

function idsOf(realm: Realm, stage?: RealmStage): string[] {
  return EVENTS.filter(
    (event) => event.realm === realm && (stage === undefined || event.stage === stage),
  ).map((event) => event.id);
}

test('历练选项按事情各写各的，不再共用同一套做法', () => {
  const pool = [...EVENTS, ...DAILY_EVENTS, ...TOGETHER_EVENTS];
  const banned = ['仔细做完，不留尾巴', '只做该做的那一部分', '记下经过，先退开', '与同门结伴前往', '约一位同阶修士同去'];
  const counts = new Map<string, number>();
  for (const event of pool) {
    const labels = event.options.map((option) => option.text);
    assert.equal(new Set(labels).size, labels.length, `${event.id} 选项文案重复`);
    for (const label of labels) {
      assert.equal(banned.includes(label), false, `${event.id} 仍用通用选项「${label}」`);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  const busiest = Math.max(...counts.values());
  assert.ok(busiest <= 12, `同一句选项出现了 ${busiest} 次`);
});

test('事件池结构：单人与多人成对，背景有出演和性格结果', () => {
  assert.equal(EVENTS.length, TOGETHER_EVENTS.length);
  assert.equal(DAILY_EVENTS.length, 0);
  assert.ok(EVENTS.length > 0);
  for (const realm of ['炼气', '筑基', '金丹'] as const) {
    assert.ok(idsOf(realm).length > 0, realm);
  }
  const ids = [...EVENTS, ...TOGETHER_EVENTS].map((event) => event.id);
  assert.equal(new Set(ids).size, ids.length);

  for (const event of [...EVENTS, ...DAILY_EVENTS, ...TOGETHER_EVENTS]) {
    assert.ok(
      (REALM_STAGES as readonly string[]).includes(event.stage),
      `${event.id} 阶位无效：${event.stage}`,
    );
    assert.ok(event.title.length > 0, `${event.id} 缺标题`);
    assert.equal(event.background, event.text, `${event.id} 背景应写进正文`);
    assert.ok(event.text.length >= 100, `${event.id} 背景 ${event.text.length} 字，太短`);
    assert.ok(event.text.includes('你'), `${event.id} 背景里应有主角`);
    const labels = (event.slots ?? []).map((slot) => slot.label);
    for (const label of ['1a 触感', '1b 声色', '2a 到来', '2b 身体', '3a 初见', '4c 识破']) {
      assert.equal(labels.includes(label), true, `${event.id} 缺 ${label}`);
    }
    assert.ok(labels.indexOf('3a 初见') < labels.indexOf('4c 识破'), `${event.id} 初见应在识破前`);
    assert.equal(event.inputs?.place, event.location, `${event.id} 地点接口应和灵地一致`);
    assert.ok(event.inputs?.item, `${event.id} 缺物品接口`);
    assert.ok(event.inputs?.technique, `${event.id} 缺功法接口`);
    const together = event.together === true;
    if (together) {
      const meetings = event.meetings ?? {};
      for (const kind of ['stranger', 'familiar', 'friend', 'sect', 'grudge'] as const) {
        const meeting = meetings[kind];
        assert.ok(meeting, `${event.id} 缺了${kind}`);
        assert.equal((meeting.slots ?? []).length, 5, `${event.id} ${kind} 应是初遇到动手五句`);
      }
      const stranger = (meetings.stranger?.slots ?? []).map((slot) => slot.text).join('');
      assert.equal(stranger.includes('〈npc〉'), false, `${event.id} 生人叙述不该叫名字`);
      assert.equal(meetings.friend?.tail.includes('〈npc〉'), true, `${event.id} 朋友才用名字`);
      const grudge = (meetings.grudge?.slots ?? []).map((slot) => slot.text).join('');
      assert.equal(grudge.includes('〈grudge〉'), true, `${event.id} 仇人要带旧账`);
      const meet = labels.indexOf('初遇');
      const debut = labels.indexOf('登场');
      const seen = labels.indexOf('4e 同行见物');
      const sight = labels.indexOf('3a 初见');
      assert.ok(meet < debut && debut < seen, `${event.id} 初遇、登场、见物次序不对`);
      const early = event.inputs?.meeting === '同来' || event.inputs?.meeting === '先到';
      if (early) assert.ok(meet < sight, `${event.id} 同来或先到的人应在看见东西之前`);
      else assert.ok(sight < meet, `${event.id} 后到或伏击应先看见东西`);
    } else {
      assert.equal(labels.includes('初遇'), false, `${event.id} 单人没有初遇`);
    }
    assert.equal(event.responses?.length, 5, `${event.id} 应有五种性格结果`);
    assert.ok(event.options.length >= 2, `${event.id} 至少要有两个选项`);
    assert.equal(event.options.length, event.responses?.length, `${event.id} 选项应与性格应对一一对应`);
    for (const option of event.options) {
      assert.ok(option.text.length > 0, `${event.id} 有选项缺文案`);
      assert.ok(
        option.cultivationGain !== undefined || option.plotFlag !== undefined,
        `${event.id} 有选项既无修为也无剧情标记（空结算）`,
      );
    }
  }
});

test('灵气从经历里来：灯亮了才写回到身上，油被拿走只剩一点', () => {
  const lamp = TOGETHER_EVENTS.find((event) => event.id === 'world-jindan-hou-together-changming');
  assert.ok(lamp, '缺少长明灯这条');
  const lampSlots = lamp.slots ?? [];
  const lampSight = lampSlots.find((slot) => slot.label === '3a 初见');
  const lampFound = lampSlots.find((slot) => slot.label === '4c 识破');
  assert.match(lampSight?.text ?? '', /长明灯/);
  assert.match(lampFound?.text ?? '', /灵气/);
  const upright = lamp.responses?.find((item) => item.word === '守正');
  const cold = lamp.responses?.find((item) => item.word === '冷酷');
  assert.ok(upright && cold);
  assert.match(upright.results['huge-success'].text, /灵气贴着灯火回到你身上/);
  assert.equal(upright.results.failure.text.includes('回到你身上'), false);
  assert.match(upright.results.failure.text, /只剩一点/);
  assert.equal(cold.results['huge-success'].text.includes('回到你身上'), false);
  assert.match(cold.results['huge-success'].text, /只剩一点/);
  assert.ok(
    cold.results['huge-success'].cultivationGain < upright.results['huge-success'].cultivationGain,
  );
});

test('单人是自语，对人说话只出现在多人事件里', () => {
  for (const event of EVENTS) {
    const spoken = JSON.stringify({
      background: event.background,
      slots: event.slots,
      performance: event.performance,
      responses: event.responses,
      options: event.options,
    });
    assert.equal(spoken.includes('「'), false, `${event.id} 不该有对人说的引号`);
    assert.equal(spoken.includes('你说'), false, `${event.id} 不该写成开口说话`);
  }
  assert.equal(
    TOGETHER_EVENTS.some((event) => event.meetings?.friend?.tail.includes('〈npc〉')),
    true,
  );
  const ui = readFileSync(new URL('../src/ui/render.ts', import.meta.url), 'utf8');
  assert.match(ui, /心理活动/);
  assert.match(ui, /对话/);
  assert.match(ui, /event-voice/);
  assert.match(ui, /event-reader/);
});

test('每条历练的周数只在 1、2、3，推进天数是自己的周数乘 7', () => {
  const seen = new Set<number>();
  for (const event of [...EVENTS, ...DAILY_EVENTS, ...TOGETHER_EVENTS]) {
    const weeks = eventWeeks(event);
    assert.equal(event.weeks, weeks, event.id);
    assert.ok(weeks === 1 || weeks === 2 || weeks === 3, event.id);
    assert.equal(eventAdvanceDays(event), weeks * 7, event.id);
    seen.add(weeks);
  }
  assert.deepEqual([...seen].sort(), [1, 2, 3]);
});

test('历练的地点写在事件上，当前只抽金木水火土', () => {
  const names = new Set([...EVENTS, ...TOGETHER_EVENTS].map((event) => event.location));
  for (const land of PLAYABLE_LOCATIONS) {
    assert.equal(names.has(land.name), true, `${land.name} 应出现在事件池里`);
  }
  assert.equal(names.has('空寂'), false);
  assert.equal(names.has('混沌'), false);
  const picked = pickEvent({
    realm: '炼气',
    stage: '前期',
    doneIds: [],
    dailyDone: {},
    day: 1,
    seed: 1,
  });
  assert.equal(names.has(picked.event?.location), true);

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
  assert.equal(empty.event?.kind, 'story');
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
  assert.equal(event?.kind, 'story');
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
  assert.ok(pool.some((event) => event.together === true));
  assert.ok(pool.every((event) => event.realm === '筑基' && event.stage === '中期'));
  const lianqiEarly = eventPool.byRealmStage('炼气', '前期').map((event) => event.id);
  assert.deepEqual(eligibleEvents('炼气', '前期', lianqiEarly), []);
  const opened = eligibleEvents('炼气', '前期', [], eventPool).map((event) => event.id);
  assert.deepEqual(opened.slice(0, idsOf('炼气', '前期').length), idsOf('炼气', '前期'));
  assert.ok(opened.some((id) => TOGETHER_EVENTS.some((event) => event.id === id)));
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
    assert.equal(again?.kind, 'story');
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
  const generated = [...TOGETHER_EVENTS];
  assert.equal(generated.length, EVENTS.length);
  for (const realm of ['炼气', '筑基', '金丹'] as const) {
    assert.ok(generated.filter((event) => event.realm === realm).length > 0, realm);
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
  assert.ok(turn.partner);
  const partner = created.npcs.find((npc) => npc.id === turn.partner?.id);
  assert.ok(partner);
  assert.equal(partner.realm, '炼气');
  assert.equal(partner.stage, '前期');
  const later = created.npcs.find((npc) => npc.stage === '中期');
  assert.ok(later);
  assert.equal(turn.partner.id === later.id, false);

  const ui = readFileSync(new URL('../src/ui/render.ts', import.meta.url), 'utf8');
  assert.match(ui, /eventPartner/);
  assert.match(ui, /fillNpcSlot/);
  assert.match(ui, /同行/);
});

test('多人正文里的人名只在显示时填上', () => {
  const people = (rosterFile as { name: string }[]).map((person) => person.name);
  for (const event of TOGETHER_EVENTS) {
    const facing = JSON.stringify({
      title: event.title,
      text: event.text,
      background: event.background,
      performance: event.performance,
      meetings: event.meetings,
      slots: event.slots,
      responses: event.responses,
      options: event.options,
    });
    for (const name of people) {
      assert.equal(facing.includes(name), false, `${event.id} 写进了${name}`);
    }
    assert.equal(event.npc?.slot, NPC_SLOT, event.id);
    assert.equal('name' in (event.npc ?? {}), false, `${event.id} 不该记下固定人名`);
  }
  const event = TOGETHER_EVENTS[0];
  assert.ok(event?.background);
  assert.equal(event.background.includes(NPC_SLOT), false);
  const friendTail = event.meetings?.friend?.tail ?? '';
  const shown = fillNpcSlot(friendTail, '青禾');
  assert.equal(shown.includes(NPC_SLOT), false);
  assert.equal(shown.includes('青禾'), true);
  assert.equal(EVENTS.some((item) => (item.background ?? '').includes(NPC_SLOT)), false);
});
