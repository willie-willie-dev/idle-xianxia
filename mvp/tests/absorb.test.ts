import assert from 'node:assert/strict';
import { test } from 'node:test';

import { absorb } from '../src/systems/absorb.ts';
import type { Location, Roots, Technique } from '../src/systems/absorb.ts';

/** 浮点比较容差，按需求使用 ±0.01。 */
const TOLERANCE = 0.01;

const ROOTS: Roots = {
  fire: 30,
  water: 25,
  wood: 40,
  metal: 0,
  earth: 0,
};

const ONES = { metal: 1, wood: 1, water: 1, fire: 1, earth: 1 };

const TECHNIQUE: Technique = { ratios: ONES };

function assertClose(actual: number, expected: number, label: string): void {
  assert.ok(
    Math.abs(actual - expected) <= TOLERANCE,
    `${label}：期望 ${expected}（±${TOLERANCE}），实际 ${actual}`,
  );
}

test('火山：火灵气按火灵根入池，土灵根为 0 时土灵气不入池', () => {
  const volcano: Location = {
    id: 'volcano',
    name: '火山',
    spirits: [
      { type: '火', amount: 200 },
      { type: '土', amount: 30 },
    ],
  };

  const result = absorb(volcano, ROOTS, TECHNIQUE);

  // 火 200 × 0.30 × 1 = 60，土 30 × 0 = 0。修为与入池 1:1。
  assertClose(result.totalAbsorbed, 60, 'totalAbsorbed');
  assertClose(result.cultivationGain, 60, 'cultivationGain');
});

test('灵泉：水/木灵气只按对应灵根入池', () => {
  const spring: Location = {
    id: 'spirit-spring',
    name: '灵泉',
    spirits: [
      { type: '水', amount: 200 },
      { type: '木', amount: 50 },
    ],
  };

  const result = absorb(spring, ROOTS, TECHNIQUE);

  // 水 200 × 0.25 = 50，木 50 × 0.40 = 20。合计 70，1:1 转修为。
  assertClose(result.totalAbsorbed, 70, 'totalAbsorbed');
  assertClose(result.cultivationGain, 70, 'cultivationGain');
});

test('对不上的五行不入池', () => {
  const roots: Roots = {
    fire: 0,
    water: 100,
    wood: 0,
    metal: 0,
    earth: 0,
  };
  const location: Location = {
    id: 'water-only',
    name: '水灵地',
    spirits: [{ type: '火', amount: 100 }],
  };

  const result = absorb(location, roots, TECHNIQUE);

  assertClose(result.totalAbsorbed, 0, 'totalAbsorbed');
  assertClose(result.cultivationGain, 0, 'cultivationGain');
});

test('五种比例改变修为，没有另一套备注系数', () => {
  const location: Location = {
    id: 'volcano',
    name: '火山',
    spirits: [
      { type: '火', amount: 200 },
      { type: '土', amount: 30 },
    ],
  };

  const base = absorb(location, ROOTS, { ratios: ONES });
  const halved = absorb(location, ROOTS, {
    ratios: { ...ONES, fire: 0.5 },
  });

  assertClose(base.cultivationGain, 60, '五种都是 1');
  assertClose(halved.cultivationGain, 30, '火比例 0.5');
  assert.notEqual(base.cultivationGain, halved.cultivationGain);
});
