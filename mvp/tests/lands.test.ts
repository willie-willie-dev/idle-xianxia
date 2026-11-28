import assert from 'node:assert/strict';
import { test } from 'node:test';

import { rootGrade, techniqueById } from '../src/data/balance.ts';
import { LOCATIONS } from '../src/data/locations.ts';
import type { Roots } from '../src/systems/absorb.ts';
import {
  addQi,
  convertHeldQi,
  emptyQi,
  gatherLandQi,
  totalQi,
} from '../src/systems/qi.ts';

const FIVE: Roots = { metal: 20, wood: 20, water: 20, fire: 20, earth: 20 };
const THREE: Roots = { metal: 0, wood: 40, water: 30, fire: 30, earth: 0 };
const ONE: Roots = { metal: 0, wood: 0, water: 0, fire: 100, earth: 0 };

test('灵根品级：一行天灵根、三行中根、五行杂灵根', () => {
  assert.equal(rootGrade(ONE).name, '天灵根');
  assert.equal(rootGrade(ONE).efficiency, 1.5);
  assert.equal(rootGrade(THREE).name, '中根');
  assert.equal(rootGrade(THREE).efficiency, 1);
  assert.equal(rootGrade(FIVE).name, '杂灵根');
  assert.equal(rootGrade(FIVE).efficiency, 0.6);
});

test('每处灵地以主灵气为多，其余只是少量', () => {
  for (const land of LOCATIONS) {
    let sawMinor = false;
    for (let seed = 1; seed <= 12; seed += 1) {
      const yieldQi = gatherLandQi(land.dominant, seed).qi;
      assert.equal(yieldQi[land.dominant], 24, land.name);
      for (const [key, amount] of Object.entries(yieldQi)) {
        if (key === land.dominant) continue;
        assert.ok(amount <= 2, `${land.name} ${key}`);
        if (amount > 0) sawMinor = true;
      }
    }
    assert.equal(sawMinor, true, land.name);
  }
});

test('炎阳诀：五行只乘这本功法的五种比例，空不加修为但被清空，混沌按半成', () => {
  const pool = addQi(addQi(addQi(emptyQi(), 'fire', 10), 'metal', 8), 'void', 6);
  const withChaos = addQi(pool, 'chaos', 4);
  const book = techniqueById('yanyang');
  const closed = convertHeldQi(withChaos, FIVE, book);
  assert.equal(closed.qi.fire, 0);
  assert.equal(closed.qi.metal, 0);
  assert.equal(closed.qi.void, 0);
  assert.equal(closed.qi.chaos, 0);
  const expected = 10 * book.ratios.fire + 8 * book.ratios.metal + 4 * 0.05;
  assert.ok(Math.abs(closed.cultivationGain - expected) < 1e-9);
  assert.equal(totalQi(closed.qi), 0);
});

test('灵根品级不改变五行转化；灵根为 0 的那一行不化，打坐仍把灵气清空', () => {
  const pool = addQi(emptyQi(), 'fire', 10);
  const broad = convertHeldQi(pool, FIVE, techniqueById('qingmu'));
  const middle = convertHeldQi(pool, THREE, techniqueById('qingmu'));
  assert.ok(Math.abs(broad.cultivationGain - 2.5) < 1e-9);
  assert.ok(Math.abs(middle.cultivationGain - broad.cultivationGain) < 1e-9);
  const noFire = convertHeldQi(pool, { ...FIVE, fire: 0, wood: 40 }, techniqueById('qingmu'));
  assert.equal(noFire.cultivationGain, 0);
  assert.equal(noFire.qi.fire, 0);
  assert.equal(totalQi(noFire.qi), 0);
});
