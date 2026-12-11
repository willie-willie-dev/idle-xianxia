import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  addQi,
  convertAll,
  convertHeldQi,
  emptyQi,
  qiForElement,
  qiMeterSlots,
  takeAsElement,
  totalQi,
} from '../src/systems/qi.ts';
import { techniqueById } from '../src/data/balance.ts';

test('混沌能顶五行，空灵气不能', () => {
  const pool = addQi(addQi(addQi(emptyQi(), 'fire', 2), 'chaos', 3), 'void', 4);
  assert.equal(qiForElement(pool, 'fire'), 5);
  assert.equal(qiForElement(pool, 'water'), 3);
  const taken = takeAsElement(pool, 'water', 5);
  assert.equal(taken.taken, 3);
  assert.equal(taken.qi.chaos, 0);
  assert.equal(taken.qi.void, 4);
  assert.equal(taken.qi.fire, 2);
});

test('convertAll 不化空灵气，其余按倍率转化', () => {
  const pool = addQi(addQi(addQi(emptyQi(), 'wood', 2), 'chaos', 4), 'void', 5);
  const closed = convertAll(pool, 10);
  assert.equal(closed.spent, 6);
  assert.ok(Math.abs(closed.cultivationGain - 22) < 1e-9);
  assert.equal(closed.qi.void, 5);
  assert.equal(totalQi(closed.qi), 5);
});

test('闭关只乘功法的五种比例', () => {
  const pool = addQi(addQi(emptyQi(), 'wood', 10), 'fire', 4);
  const roots = { metal: 20, wood: 20, water: 20, fire: 20, earth: 20 };
  const book = techniqueById('qingmu');
  const closed = convertHeldQi(pool, roots, book);
  const expected = 10 * book.ratios.wood + 4 * book.ratios.fire;
  assert.ok(Math.abs(closed.cultivationGain - expected) < 1e-9);
  assert.equal(closed.qi.wood, 0);
  assert.equal(closed.qi.fire, 0);
  const other = convertHeldQi(pool, roots, techniqueById('liehuo'));
  assert.notEqual(other.cultivationGain, closed.cultivationGain);
});

test('灵气槽按灵根分成百分之百，储量超过灵根就停在满', () => {
  const roots = { metal: 10, wood: 70, water: 5, fire: 9, earth: 6 };
  const qi = addQi(emptyQi(), 'wood', 5);
  const slots = qiMeterSlots(roots, qi);
  assert.deepEqual(slots.map((slot) => slot.key), ['metal', 'wood', 'water', 'fire', 'earth']);
  const wood = slots.find((slot) => slot.key === 'wood');
  assert.ok(wood);
  assert.equal(wood.span, 0.7);
  assert.equal(wood.fill, 5 / 70);
  const metal = slots.find((slot) => slot.key === 'metal');
  assert.equal(metal?.fill, 0);
  assert.equal(metal?.span, 0.1);
  const overflow = qiMeterSlots(roots, addQi(emptyQi(), 'metal', 40));
  assert.equal(overflow.find((slot) => slot.key === 'metal')?.fill, 1);
  const noWood = qiMeterSlots({ ...roots, wood: 0 }, qi);
  assert.equal(noWood.some((slot) => slot.key === 'wood'), false);
  assert.equal(noWood.reduce((sum, slot) => sum + slot.span, 0), 1);
});
