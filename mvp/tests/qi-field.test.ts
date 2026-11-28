import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyQi } from '../src/systems/qi.ts';
import type { QiPool } from '../src/systems/qi.ts';
import {
  PULSE_DURATION,
  QI_FIELD_CAP,
  createPulse,
  moteCounts,
  pulseStrength,
  reconcileMotes,
  stepMote,
  stepPulse,
} from '../src/ui/qi-field.ts';
import type { Mote } from '../src/ui/qi-field.ts';

test('灵气池空时只有几颗淡粒子', () => {
  const counts = moteCounts(emptyQi());
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  assert.equal(total, 6);
  assert.equal(counts.fire, 0);
});

test('粒子数量跟着灵气种类走，总数有上限', () => {
  const qi: QiPool = {
    metal: 0,
    wood: 2,
    water: 0,
    fire: 40,
    earth: 0,
    void: 0,
    chaos: 8,
  };
  const counts = moteCounts(qi);
  assert.ok(counts.fire > counts.wood);
  assert.equal(counts.metal, 0);
  assert.ok(counts.chaos >= 1);
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  assert.ok(total <= QI_FIELD_CAP);
});

test('粒子走出边界后从对面回来', () => {
  const mote: Mote = { key: 'fire', x: 1, y: 10, vx: -100, vy: 0, r: 2, a: 0.2 };
  stepMote(mote, 80, 40, 1);
  assert.ok(mote.x > 80);
});

test('对账只补缺的种类，不多留', () => {
  const have: Mote = { key: 'wood', x: 3, y: 4, vx: 1, vy: 1, r: 1, a: 0.2 };
  const counts = moteCounts(emptyQi());
  counts.wood = 1;
  counts.metal = 0;
  counts.void = 0;
  const next = reconcileMotes([have], counts, 20, 20, () => 0.5);
  assert.equal(next.length, 1);
  assert.equal(next[0], have);
});

test('气动脉冲按时长衰减并在结束后归空', () => {
  const start = createPulse('breakthrough');
  assert.equal(pulseStrength(start), 0);
  const mid = stepPulse(start, PULSE_DURATION.breakthrough * 0.4);
  assert.ok(mid !== null);
  assert.ok(pulseStrength(mid) > 0.7);
  const done = stepPulse(mid, PULSE_DURATION.breakthrough);
  assert.equal(done, null);
  assert.equal(pulseStrength(done), 0);
});

test('闭关脉冲把粒子轻柔拉向案头中心，破境脉冲向外推开', () => {
  const absorbPulse = stepPulse(createPulse('absorb'), 0.35);
  const inward: Mote = { key: 'metal', x: 180, y: 180, vx: 0, vy: 0, r: 2, a: 0.2 };
  const distBefore = Math.hypot(100 - inward.x, 48 - inward.y);
  stepMote(inward, 200, 200, 0.2, absorbPulse);
  const distAfter = Math.hypot(100 - inward.x, 48 - inward.y);
  assert.ok(distAfter < distBefore);

  const breakPulse = stepPulse(createPulse('breakthrough'), 0.4);
  const outward: Mote = { key: 'metal', x: 140, y: 80, vx: 0, vy: 0, r: 2, a: 0.2 };
  const d0 = Math.hypot(100 - outward.x, 48 - outward.y);
  stepMote(outward, 200, 200, 0.2, breakPulse);
  const d1 = Math.hypot(100 - outward.x, 48 - outward.y);
  assert.ok(d1 > d0);
});
