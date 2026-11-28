import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createTimeService } from '../src/time/time-service.ts';
import { addQi, emptyQi, totalQi } from '../src/systems/qi.ts';
import type { TechniqueItem } from '../src/types.ts';
import { chooseNpcIntent, equipBestTechnique } from '../src/world/npc-decide.ts';
import { seedWorldNpcs } from '../src/world/roster.ts';
import { stepWorld } from '../src/world/step.ts';

function book(id: string): TechniqueItem {
  return {
    uid: `book-${id}`,
    kind: 'technique',
    techniqueId: id,
    fromEventId: 'test',
    obtainedAt: 0,
  };
}

function roster() {
  return seedWorldNpcs('hero');
}

test('没有功法时，哪怕修为和灵气都够，也先去历练', () => {
  const npc = roster()[0];
  assert.ok(npc);
  assert.equal(npc.techniqueId, null);
  npc.cultivation = 100;
  npc.qi = addQi(emptyQi(), 'chaos', 20);
  assert.equal(chooseNpcIntent(npc), 'lianxi');
});

test('只有空灵气时不去打坐', () => {
  const npc = roster()[0];
  assert.ok(npc);
  npc.techniqueId = 'qingmu';
  npc.cultivation = 10;
  npc.qi = addQi(emptyQi(), 'void', 12);
  assert.equal(chooseNpcIntent(npc), 'lianxi');
});

test('有功法且修为够门槛就突破，灵气够就打坐，没有灵气再历练', () => {
  const npc = roster()[0];
  assert.ok(npc);
  npc.techniqueId = 'qingmu';
  npc.cultivation = 100;
  npc.qi = addQi(emptyQi(), 'chaos', 8);
  assert.equal(chooseNpcIntent(npc), 'breakthrough');

  npc.cultivation = 10;
  assert.equal(chooseNpcIntent(npc), 'meditate');

  npc.qi = emptyQi();
  assert.equal(chooseNpcIntent(npc), 'lianxi');
});

test('背包里有更好的功法就换上', () => {
  const npc = roster()[0];
  assert.ok(npc);
  npc.techniqueId = 'qingmu';
  npc.inventory = [book('qingmu'), book('xuanshui')];
  assert.equal(equipBestTechnique(npc), true);
  assert.equal(npc.techniqueId, 'xuanshui');
  assert.equal(equipBestTechnique(npc), false);
});

test('世界推进时：无功法先历练，有功法且灵气够就十倍打坐', () => {
  const npcs = roster();
  const seeker = npcs[0];
  const sitter = npcs[1];
  assert.ok(seeker && sitter);
  seeker.cultivation = 120;
  seeker.qi = addQi(emptyQi(), 'fire', 9);
  sitter.techniqueId = 'qingmu';
  sitter.cultivation = 4;
  sitter.qi = addQi(emptyQi(), 'chaos', 3);
  sitter.inventory = [book('qingmu')];

  const stepped = stepWorld(
    {
      clock: { day: 1, tick: 0 },
      days: 1,
      reason: { kind: 'absorb' },
      protagonistId: 'hero',
      protagonistCultivation: 0,
      npcs,
    },
    createTimeService(),
  );

  const afterSeeker = stepped.npcs.find((item) => item.id === seeker.id);
  const afterSitter = stepped.npcs.find((item) => item.id === sitter.id);
  assert.ok(afterSeeker && afterSitter);
  assert.equal(afterSeeker.stage, '前期');
  assert.equal(afterSeeker.history.filter((entry) => entry.text.startsWith('历练')).length, 1);
  assert.ok(totalQi(afterSeeker.qi ?? emptyQi()) > 0);
  assert.equal(totalQi(afterSitter.qi ?? emptyQi()), 0);
  assert.ok(
    afterSitter.history.some((entry) => entry.text.startsWith('闭关打坐')),
    '有功法且灵气够时应闭关',
  );
  assert.ok(afterSitter.cultivation > 4);
});
