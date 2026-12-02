import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMemoryApp } from '../src/app.ts';
import { eventAdvanceDays, weekOfDay } from '../src/event/weeks.ts';
import { DAILY_EVENTS } from '../src/data/daily-events.ts';
import { EVENTS } from '../src/data/events.ts';
import { MemoryCharacterRepository, withDefaults } from '../src/storage/repository.ts';
import { createTimeService } from '../src/time/time-service.ts';
import type { MvpCharacter } from '../src/types.ts';
import { meetingKind, normalizeRelations, relationBetween, relationLabel, SELF } from '../src/world/relations.ts';
import { WORLD_NPC_COUNT, npcRecentLine, seedWorldNpcs } from '../src/world/roster.ts';
import { stepWorld } from '../src/world/step.ts';

const ROOT_KEYS = ['metal', 'wood', 'water', 'fire', 'earth'] as const;

test('每个角色自己的世界有五名同世修士，灵根合计 100，性格阳面抄灵根', async () => {
  const repo = new MemoryCharacterRepository();
  const first = await repo.create({ name: '沈青' });
  const second = await repo.create({ name: '江晚' });

  assert.equal(first.npcs.length, WORLD_NPC_COUNT);
  assert.equal(second.npcs.length, WORLD_NPC_COUNT);
  assert.notDeepEqual(
    first.npcs.map((npc) => npc.id),
    second.npcs.map((npc) => npc.id),
  );
  assert.deepEqual(seedWorldNpcs(first.id).map((npc) => npc.id), first.npcs.map((npc) => npc.id));

  for (const npc of first.npcs) {
    const sum = ROOT_KEYS.reduce((total, key) => total + npc.spiritRoots[key], 0);
    assert.equal(sum, 100, npc.name);
    for (const key of ROOT_KEYS) {
      assert.equal(npc.personality[key].yang, npc.spiritRoots[key]);
      assert.equal(npc.personality[key].yin, npc.spiritRoots[key]);
      assert.ok(npc.spiritRoots[key] >= 1);
    }
    assert.equal(npc.history[0]?.day, 1);
    assert.equal(typeof npc.avatarSet, 'string');
    assert.equal(npc.avatarSet?.startsWith('npc-'), true, npc.name);
  }
  assert.deepEqual(
    first.npcs.map((npc) => npc.name),
    second.npcs.map((npc) => npc.name),
  );
});

test('老存档没有同世修士时，按角色 id 补回同一套五人', async () => {
  const repo = new MemoryCharacterRepository();
  const created = await repo.create({ name: '沈青' });
  const legacy = { ...created } as MvpCharacter;
  delete (legacy as { npcs?: unknown }).npcs;
  const restored = withDefaults(legacy);
  assert.deepEqual(
    restored.npcs.map((npc) => npc.name),
    created.npcs.map((npc) => npc.name),
  );
});

test('世界节拍只有一只钟：主角增量、事件和同世慢走一起出去', () => {
  const roster = seedWorldNpcs('hero');
  const npc = roster[0];
  assert.ok(npc);
  const before = npc.cultivation;
  const stepped = stepWorld(
    {
      clock: { day: 1, tick: 0 },
      days: 2,
      reason: { kind: 'absorb' },
      protagonistId: 'hero',
      protagonistCultivation: 10,
      npcs: roster,
      deltas: [{ actorId: 'hero', cultivationDelta: 4 }],
      events: [{ id: 'evt-1', actorId: npc.id, title: '夜读', cultivationGain: 1 }],
    },
    createTimeService(),
  );

  assert.deepEqual(stepped.clock, { day: 3, tick: 2 });
  assert.equal(stepped.cultivation, 14);
  assert.equal(stepped.npcs.length, WORLD_NPC_COUNT);
  const moved = stepped.npcs.find((item) => item.id === npc.id);
  assert.ok(moved);
  assert.ok(moved.cultivation >= before + 1 + npc.pace * 2);
  assert.equal(moved.history.filter((entry) => entry.text.startsWith('历练')).length, 1);
  assert.equal(stepped.events.length, 1 + WORLD_NPC_COUNT);
  assert.equal(stepped.events[0]?.actorId, npc.id);
  assert.equal(stepped.events[0]?.cultivation, before + 1);
  assert.equal(moved.history.at(-1)?.day, 3);
  assert.equal(npc.cultivation, before);
});

test('闭关打坐即使传入 0 天，世界钟也至少走一天', () => {
  const roster = seedWorldNpcs('hero');
  const stepped = stepWorld(
    {
      clock: { day: 1, tick: 0 },
      days: 0,
      reason: { kind: 'absorb' },
      protagonistId: 'hero',
      protagonistCultivation: 10,
      npcs: roster,
    },
    createTimeService(),
  );
  assert.equal(stepped.clock.day, 2);
  assert.ok((stepped.npcs[0]?.cultivation ?? 0) > (roster[0]?.cultivation ?? 0));
});

test('吸收推进一天时，这名角色的五名同世修士跟着涨修为', async () => {
  const app = createMemoryApp();
  const created = await app.create('沈青');
  const event = [...EVENTS, ...DAILY_EVENTS].find((item) => item.id === 'world-lianqi-qian-solo-mogen');
  assert.ok(event);
  const granted = await app.resolveEvent(event, 0);
  const technique = granted.granted[0];
  assert.ok(technique);
  await app.equipTechnique(0, technique.uid);

  const before = app.current();
  assert.ok(before);
  before.qi = { ...before.qi, wood: before.qi.wood + 10 };
  const day = before.time.day;
  const paces = before.npcs.map((npc) => npc.cultivation);
  await app.absorb();
  const after = app.current();
  assert.ok(after);
  assert.equal(after.time.day, day + 1);
  assert.equal(after.npcs.length, 5);
  after.npcs.forEach((npc, index) => {
    assert.ok(npc.cultivation > (paces[index] ?? 0));
    assert.equal(npc.history.at(-1)?.day, after.time.day);
  });
  assert.equal(created.npcs[0]?.cultivation, 3);
  assert.ok((before.npcs[0]?.cultivation ?? 0) > 3);
});

test('时间前进时，五名同世修士各结算一次历练并写回修为', () => {
  const roster = seedWorldNpcs('hero');
  const before = roster.map((npc) => ({
    cultivation: npc.cultivation,
    stamina: npc.stamina,
  }));
  const stepped = stepWorld(
    {
      clock: { day: 1, tick: 0 },
      days: 1,
      reason: { kind: 'manual', label: '打坐' },
      protagonistId: 'hero',
      protagonistCultivation: 10,
      npcs: roster,
    },
    createTimeService(),
  );
  assert.equal(stepped.clock.day, 2);
  assert.equal(stepped.events.length, WORLD_NPC_COUNT);
  stepped.npcs.forEach((npc, index) => {
    const start = before[index];
    assert.ok(start);
    assert.ok(npc.cultivation >= start.cultivation + npc.pace);
    const finished =
      (npc.doneIds?.length ?? 0) === 1 || Object.keys(npc.dailyDone ?? {}).length === 1;
    assert.equal(finished, true, `${npc.name} 应在自己的灵地完成一条历练`);
    assert.equal(npc.history.filter((entry) => entry.text.startsWith('历练')).length, 1);
    assert.equal(npc.history.at(-1)?.day, 2);
    assert.equal(typeof npc.stamina, 'number');
    assert.ok(Array.isArray(npc.inventory));
  });
});

test('每条历练至少走一天，写明天数的按自己的天数走', async () => {
  const app = createMemoryApp();
  await app.create('沈青');
  for (const event of [...EVENTS, ...DAILY_EVENTS]) {
    const before = app.current();
    assert.ok(before);
    const turn = await app.resolveEvent(event, 0);
    const expected = eventAdvanceDays(event);
    assert.equal(turn.character.time.day, before.time.day + expected, event.id);
  }
});

test('历练按自己的周数推进，主角和同世界面走同一周', async () => {
  assert.equal(weekOfDay(1), 1);
  assert.equal(weekOfDay(7), 1);
  assert.equal(weekOfDay(8), 2);

  const app = createMemoryApp();
  await app.create('沈青');
  const byWeeks = [1, 2, 3].map((weeks) => {
    const event = [...EVENTS, ...DAILY_EVENTS].find((item) => item.weeks === weeks);
    assert.ok(event, `应有 ${weeks} 周的事件`);
    return event;
  });

  let day = 1;
  for (const event of byWeeks) {
    const turn = await app.resolveEvent(event, 0);
    day += eventAdvanceDays(event);
    const week = weekOfDay(day);
    assert.equal(turn.character.time.day, day, `${event.id} 只推进自己的 ${event.weeks} 周`);
    assert.equal(weekOfDay(turn.character.time.day), week);
    for (const npc of turn.character.npcs) {
      const last = npc.history.at(-1);
      assert.equal(last?.day, turn.character.time.day, npc.name);
      assert.equal(last?.text.includes(`第 ${week} 周`), true, npc.name);
    }
  }
  assert.equal(day, 1 + 7 + 14 + 21);
  assert.equal(weekOfDay(day), 7);
});

test('没有关系记录就是生人，仇按笔数和事由记在同一行', async () => {
  const repo = new MemoryCharacterRepository();
  const character = await repo.create({ name: '沈青' });
  assert.deepEqual(character.relations, []);
  assert.equal(relationLabel(relationBetween(character.relations, SELF, 'fangchi')), '不相识');
  const loaded = withDefaults({
    ...character,
    relations: [
      {
        pair: ['fangchi', SELF],
        bond: 'friend',
        grudges: [{ weight: 2, what: '你抢走了井栏上的藤。', eventId: 'world-lianqi-qian-together-mogen', day: 8 }],
      },
    ],
  } as MvpCharacter);
  const row = relationBetween(loaded.relations, SELF, 'fangchi');
  assert.equal(row?.bond, 'friend');
  assert.equal(meetingKind(row), 'grudge');
  assert.equal(relationLabel(row).includes('你抢走了井栏上的藤'), true);
  assert.deepEqual(normalizeRelations([{ pair: ['a', 'a'], bond: 'friend' }]), []);
});

test('同世近况取最后一条修行记录，过长截断，没有记录时给空状态', () => {
  assert.equal(npcRecentLine([]), '尚无近况');
  assert.equal(npcRecentLine([{ text: '   ' }]), '尚无近况');
  assert.equal(npcRecentLine([{ text: '入世，灵根已定' }]), '入世，灵根已定');
  const long = '甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申';
  assert.equal(npcRecentLine([{ text: '较早' }, { text: long }]), `${long.slice(0, 18)}…`);
});
