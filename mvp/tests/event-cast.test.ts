import assert from 'node:assert/strict';
import { test } from 'node:test';

import { peopleOnPage, stageCast, stageSlots } from '../src/ui/event-cast.ts';

const cast = stageCast(
  { name: '清微', avatarSet: 'player-set' },
  [{ name: '阿青', avatarSet: 'npc-aqing', id: 'aqing' }],
);

test('只有地点、没有人的句子不把人请上台', () => {
  const shown = peopleOnPage(
    { kind: 'narration', text: '井气从栏缝里升上来，石栏上全是潮。' },
    cast,
  );
  assert.deepEqual(shown, []);
});

test('写到「你」或主角名字时露出主角半身', () => {
  const byYou = peopleOnPage({ kind: 'narration', text: '你在灵泉的井栏歇脚。' }, cast);
  assert.deepEqual(byYou.map((item) => item.person.key), ['player']);
  assert.equal(byYou[0]?.speaking, false);

  const byName = peopleOnPage({ kind: 'narration', text: '清微掌心在栏上抹过。' }, cast);
  assert.deepEqual(byName.map((item) => item.person.name), ['清微']);
});

test('生人只称那人、一个人或对方时，仍对上唯一的同行', () => {
  const shown = peopleOnPage(
    { kind: 'narration', text: '几步外还站着一个人。对面那人动了手。你认出对方。' },
    cast,
  );
  assert.deepEqual(
    shown.map((item) => item.person.name),
    ['清微', '阿青'],
  );
  assert.equal(stageSlots(shown).other?.person.avatarSet, 'npc-aqing');
});

test('对白按说话的人站出来，台词里没写名字也算', () => {
  const npc = peopleOnPage(
    { kind: 'speech', speaker: '阿青', text: '软着的才能入药，我现在就摘。' },
    cast,
  );
  assert.equal(npc.length, 1);
  assert.equal(npc[0]?.person.name, '阿青');
  assert.equal(npc[0]?.speaking, true);

  const self = peopleOnPage({ kind: 'thought', speaker: '你', text: '先别摘。' }, cast);
  assert.equal(self[0]?.person.key, 'player');
  assert.equal(self[0]?.speaking, true);
});

test('两人同页时，正在说话的同行占右侧', () => {
  const shown = peopleOnPage(
    { kind: 'speech', speaker: '阿青', text: '清微，你先让开。' },
    cast,
  );
  const slots = stageSlots(shown);
  assert.equal(slots.player?.speaking, false);
  assert.equal(slots.other?.person.name, '阿青');
  assert.equal(slots.other?.speaking, true);
});

test('同行不止一人时，那人只对上最先出场的那一个', () => {
  const many = stageCast(
    { name: '清微' },
    [
      { name: '阿青', id: 'a' },
      { name: '白薇', id: 'b' },
    ],
  );
  const shown = peopleOnPage({ kind: 'narration', text: '那人伸手。白薇没有动。' }, many);
  assert.deepEqual(shown.map((item) => item.person.name), ['阿青', '白薇']);
  assert.equal(stageSlots(shown).other?.person.name, '阿青');
});
