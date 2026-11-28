import assert from 'node:assert/strict';
import { test } from 'node:test';

import { WUXING_KEYS, rollWuxing } from '../src/wuxing/roll.ts';

test('五行抽取合计 100，单行可以到 100，不超过 100', () => {
  const pure = rollWuxing(() => 0);
  const sum = WUXING_KEYS.reduce((total, key) => total + pure[key], 0);
  assert.equal(sum, 100);
  assert.equal(Math.max(...WUXING_KEYS.map((key) => pure[key])), 100);
  for (const key of WUXING_KEYS) {
    assert.ok(pure[key] >= 0 && pure[key] <= 100);
  }

  let sawHigh = false;
  for (let i = 0; i < 40; i += 1) {
    let n = i;
    const rolled = rollWuxing(() => {
      n += 1;
      return (n % 7) / 7;
    });
    const total = WUXING_KEYS.reduce((acc, key) => acc + rolled[key], 0);
    assert.equal(total, 100);
    for (const key of WUXING_KEYS) {
      assert.ok(rolled[key] <= 100);
      if (rolled[key] >= 60) sawHigh = true;
    }
  }
  assert.equal(sawHigh, true);
});
