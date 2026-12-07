import assert from 'node:assert/strict';
import { test } from 'node:test';

import { personalityFromRoots } from '../src/data/balance.ts';
import { describeAdventureCheck } from '../src/systems/personality.ts';
import type { Personality } from '../src/types.ts';
import { describeOracle, layoutOracle, nearestGap } from '../src/ui/oracle.ts';

function personality(patch: Partial<Personality> = {}): Personality {
  const base = personalityFromRoots({
    fire: 10,
    water: 10,
    wood: 10,
    metal: 10,
    earth: 10,
  });
  return { ...base, ...patch };
}

test('阳面压过阴面时，灵珠从掷点向大成滑，余量指向更近的档线', () => {
  const check = describeAdventureCheck(
    personality({ metal: { yang: 30, yin: 4 } }),
    '金',
    62,
    12,
  );
  assert.equal(check.roll, 62);
  assert.equal(check.lean, 26);
  assert.equal(check.adjusted, 36);
  assert.equal(check.tier, 'success');

  const layout = layoutOracle(check);
  assert.ok(layout.landPct < layout.rollPct);
  assert.ok(Math.abs(layout.bands.reduce((sum, band) => sum + band.width, 0) - 100) < 0.05);
  assert.equal(layout.bands.find((band) => band.active)?.tier, 'success');
  assert.equal(nearestGap(check.adjusted, check.tier), 9);

  const view = describeOracle(check);
  assert.match(view.slide, /守正托 26/);
  assert.match(view.verse, /守正压过冷酷/);
  assert.match(view.verse, /从 62 托到 36/);
  assert.match(view.verse, /再高 9 就落到失手/);
  assert.match(view.qi, /12 × 1 = 12/);
  assert.equal(view.still, false);
  assert.equal(view.close, false);
  assert.ok(view.travelMs > 520);
});

test('贴着档线时标成一线之隔，滑动时间跟着差距变', () => {
  const check = describeAdventureCheck(
    personality({ fire: { yang: 6, yin: 0 } }),
    '火',
    20,
    8,
  );
  assert.equal(check.adjusted, 14);
  assert.equal(check.tier, 'huge-success');
  const view = describeOracle(check);
  assert.equal(view.close, true);
  assert.match(view.verse, /再高 1 就落到成功，一线之隔/);
  assert.match(view.seal, /贴线 1/);
  assert.match(view.qi, /× 2 = 16/);
});

test('心性持平时灵珠不偏，大败深入时尺面会把落点包进来', () => {
  const even = describeAdventureCheck(
    personality({ water: { yang: 10, yin: 10 } }),
    '水',
    50,
    4,
  );
  assert.equal(even.lean, 0);
  assert.equal(even.adjusted, 50);
  assert.equal(even.tier, 'failure');
  const evenView = describeOracle(even);
  assert.equal(evenView.still, true);
  assert.equal(evenView.slide, '心性持平');
  assert.match(evenView.verse, /灵珠停在掷点 50/);
  assert.equal(evenView.travelMs, 280);

  const deep = describeAdventureCheck(
    personality({ earth: { yang: 0, yin: 40 } }),
    '土',
    90,
    8,
  );
  assert.equal(deep.adjusted, 130);
  assert.equal(deep.tier, 'huge-failure');
  const layout = layoutOracle(deep);
  assert.ok(layout.domainHi > 130);
  assert.ok(layout.landPct < 100);
  const view = describeOracle(deep);
  assert.match(view.slide, /吝啬拽 40/);
  assert.match(view.verse, /大败里深入 55，拉开了一大截/);
  assert.match(view.qi, /8 × 0\.25 = 2/);
  assert.equal(view.elementClass, 'is-earth');
});
