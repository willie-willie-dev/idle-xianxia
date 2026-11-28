import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_ROOTS,
  START_TECHNIQUE,
  nextThresholdOf,
} from '../src/data/balance.ts';
import {
  DEFAULT_LOCATION_ID,
  LOCATIONS,
  SPIRIT_SPRING,
  VOLCANO,
  findLocation,
} from '../src/data/locations.ts';
import { absorb } from '../src/systems/absorb.ts';
import type { AbsorbResult } from '../src/systems/absorb.ts';
import { cultivate } from '../src/systems/cultivate.ts';

const EPS = 1e-9;

function close(actual: number, expected: number, label: string): void {
  assert.ok(
    Math.abs(actual - expected) <= EPS,
    `${label}：期望 ${expected}，实际 ${actual}`,
  );
}

test('cultivate：青木诀在火山按火、土两种比例折算', () => {
  const absorption = absorb(VOLCANO, DEFAULT_ROOTS, START_TECHNIQUE);
  // 火 200×0.20×0.25 + 土 30×0.20×0.10 = 10.6。修为与之 1:1。
  close(absorption.totalAbsorbed, 10.6, 'totalAbsorbed');
  close(absorption.cultivationGain, 10.6, 'cultivationGain');
  close(cultivate(absorption).cultivationGain, 10.6, 'cultivate 产出');
});

test('cultivate：青木诀在灵泉按水、木两种比例折算', () => {
  const absorption = absorb(SPIRIT_SPRING, DEFAULT_ROOTS, START_TECHNIQUE);
  // 水 200×0.20×0.40 + 木 50×0.20×1 = 26
  close(absorption.totalAbsorbed, 26, 'totalAbsorbed');
  close(cultivate(absorption).cultivationGain, 26, 'cultivate 产出');
});

test('cultivate：原样透传 absorb 的 cultivationGain（不二次换算）', () => {
  for (const location of LOCATIONS) {
    const absorption = absorb(location, DEFAULT_ROOTS, START_TECHNIQUE);
    assert.equal(cultivate(absorption).cultivationGain, absorption.cultivationGain);
  }
});

test('cultivate：相克的负数照单收下，NaN 收成 0', () => {
  const negative: AbsorbResult = {
    absorbed: {},
    totalAbsorbed: -10,
    cultivationGain: -10,
  };
  assert.equal(cultivate(negative).cultivationGain, -10);

  const broken = {
    absorbed: {},
    totalAbsorbed: Number.NaN,
    cultivationGain: Number.NaN,
  };
  assert.equal(cultivate(broken).cultivationGain, 0);
});

test('节奏验算：青木诀在火山上按吸收表折算，次数能攒满炼气前期', () => {
  const perTurn = cultivate(absorb(VOLCANO, DEFAULT_ROOTS, START_TECHNIQUE))
    .cultivationGain;
  const threshold = nextThresholdOf('炼气', '前期');
  close(perTurn, 10.6, '每次修为');
  const turns = Math.ceil(threshold / perTurn);
  assert.ok(perTurn * (turns - 1) < threshold);
  assert.ok(perTurn * turns >= threshold);
});

test('locations：七处灵地与 id 查找', () => {
  assert.equal(LOCATIONS.length, 7);
  assert.deepEqual(
    LOCATIONS.map((location) => location.name),
    ['金脉', '青林', '灵泉', '火山', '厚土', '空寂', '混沌'],
  );
  assert.deepEqual(
    LOCATIONS.map((location) => location.dominant),
    ['metal', 'wood', 'water', 'fire', 'earth', 'void', 'chaos'],
  );
  assert.equal(findLocation(DEFAULT_LOCATION_ID), VOLCANO);
  assert.equal(findLocation('spirit-spring'), SPIRIT_SPRING);
  // 未知 id 回落到缺省灵地
  assert.equal(findLocation('nowhere'), VOLCANO);
  assert.equal(findLocation(undefined), VOLCANO);
});
