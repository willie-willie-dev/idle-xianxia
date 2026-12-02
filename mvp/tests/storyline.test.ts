import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  PLOT_TYPES,
  TREASURE_WORLD,
  expandTemplate,
  isTreasurePlaceholder,
  selectBeat,
  storylineBoard,
  storylineSettlement,
} from '../src/event/storyline.ts';

test('故事线：十二种情节按顺序，模板按事物展开，结算不给修为', () => {
  assert.deepEqual(PLOT_TYPES, [
    '开头',
    '矛盾起点',
    '主角成长',
    '伏笔',
    '铺垫',
    '转折',
    '低谷',
    '机缘',
    '抉择',
    '矛盾爆发',
    '收束',
    '余波',
  ]);
  const entity = TREASURE_WORLD.entities[0];
  const beats = expandTemplate(entity, TREASURE_WORLD, { who: '浮生', cultivation: 12 });
  assert.equal(beats.length, PLOT_TYPES.length);
  assert.equal(new Set(beats.map((beat) => beat.plotType)).size, 12);
  assert.ok(beats.every((beat) => beat.entityId === entity.id && beat.templateId === '争夺宝物'));
  assert.match(beats[0].text, /宝物甲/);
  assert.match(beats[0].text, /玉简/);
  assert.match(beats[2].text, /修为 12/);
  for (const item of TREASURE_WORLD.entities) {
    const chain = expandTemplate(item, TREASURE_WORLD, { who: '浮生', cultivation: 12 });
    assert.equal(chain.length, 12);
    chain.forEach((beat, index) => {
      assert.equal(beat.prevId ?? null, index === 0 ? null : chain[index - 1].id);
      assert.equal(beat.nextId ?? null, index === chain.length - 1 ? null : chain[index + 1].id);
      assert.ok(beat.text.length >= 100 && beat.text.length <= 200);
    });
  }

  const first = selectBeat(TREASURE_WORLD, 0, { who: '浮生', cultivation: 12 });
  assert.equal(first, null);
  assert.equal(selectBeat(TREASURE_WORLD, 10, { who: '浮生', cultivation: 12 }), null);
  assert.ok(TREASURE_WORLD.entities.every((item) => isTreasurePlaceholder(item)));
  assert.deepEqual(
    TREASURE_WORLD.entities.map((item) => item.name),
    ['宝物甲', '宝物乙', '宝物丙'],
  );
  assert.deepEqual(storylineSettlement(), { cultivationGain: 0 });

  const board = storylineBoard('浮生', 12);
  assert.equal(board.settled, false);
  assert.equal(board.cultivationGain, 0);
  assert.equal(board.staminaCost, 0);
  assert.equal(board.qiSpent, 0);
  assert.equal(board.daysElapsed, 0);
  assert.equal(board.treasures.length, 3);
  assert.ok(board.treasures.every((row) => row.placeholder && row.plots.length === 12));
  assert.deepEqual(board.treasures[0]?.plots, [...PLOT_TYPES]);
});
