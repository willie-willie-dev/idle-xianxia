import assert from 'node:assert/strict';
import { test } from 'node:test';

import { techniquesOfRealm } from '../src/data/balance.ts';
import { eventPool, suitableCompany } from '../src/event/index.ts';
import { applyOption } from '../src/event/resolver.ts';
import type { Personality } from '../src/types.ts';

function persona(yang: number, yin: number): Personality {
  const pole = { yang, yin };
  return {
    fire: { ...pole },
    water: { ...pole },
    wood: { ...pole },
    metal: { ...pole },
    earth: { ...pole },
  };
}

const event = eventPool.byId('lianqi-01');
if (event === null) throw new Error('缺少山道拾遗');

test('山道拾遗是可重复的日常，不是一次性奇遇', () => {
  assert.equal(event.kind, 'daily');
  assert.equal(event.id, 'lianqi-01');
  assert.equal(event.title, '山道拾遗');
});

test('没带性格时仍按选项原文给修为，不分档', () => {
  const outcome = applyOption({ cultivation: 20, rngSeed: 10 }, event, 0);
  assert.equal(outcome.cultivationGain, 8);
  assert.equal(outcome.tier, undefined);
  assert.equal(outcome.check, undefined);
  assert.equal(outcome.outcome, event.options[0].outcome);
  assert.equal(outcome.outcome.includes('（性格：'), false);
  assert.equal(
    techniquesOfRealm('炼气').some((def) => def.id === outcome.grants[0]),
    true,
  );
});

test('阳阴相抵：掷点落进大成、成功、失手、大败，修为按 2 / 1 / 0.5 / 0.25', () => {
  const cases = [
    { seed: 10, tier: 'huge-success', gain: 16 },
    { seed: 20, tier: 'success', gain: 8 },
    { seed: 50, tier: 'failure', gain: 4 },
    { seed: 90, tier: 'huge-failure', gain: 2 },
  ] as const;

  for (const item of cases) {
    const outcome = applyOption(
      { cultivation: 0, rngSeed: item.seed, personality: persona(0, 0), element: '金' },
      event,
      0,
    );
    assert.equal(outcome.tier, item.tier, `seed ${item.seed}`);
    assert.equal(outcome.cultivationGain, item.gain, `seed ${item.seed}`);
    assert.equal(
      techniquesOfRealm('炼气').some((def) => def.id === outcome.grants[0]),
      true,
    );
  }
});

test('阳高把同一掷点推向大成，阴高推向失手或大败', () => {
  const boosted = applyOption(
    { cultivation: 0, rngSeed: 20, personality: persona(15, 0), element: '金' },
    event,
    0,
  );
  assert.equal(boosted.tier, 'huge-success');
  assert.equal(boosted.cultivationGain, 16);
  assert.equal(boosted.check?.roll, 20);
  assert.equal(boosted.check?.lean, 15);
  assert.equal(boosted.check?.adjusted, 5);
  assert.equal(boosted.check?.baseGain, 8);
  assert.equal(boosted.check?.factor, 2);
  assert.ok(boosted.outcome.includes('（性格：守正。守正让你按「就地以神识探入」该有的分寸去做，不走偏门）'));
  assert.ok(boosted.outcome.includes('（检定：大成。「就地以神识探入」做成了，该得的都进了手里）'));

  const slipped = applyOption(
    { cultivation: 0, rngSeed: 10, personality: persona(0, 40), element: '金' },
    event,
    0,
  );
  assert.equal(slipped.tier, 'failure');
  assert.equal(slipped.cultivationGain, 4);

  const collapsed = applyOption(
    { cultivation: 0, rngSeed: 90, personality: persona(0, 40), element: '金' },
    event,
    0,
  );
  assert.equal(collapsed.tier, 'huge-failure');
  assert.equal(collapsed.cultivationGain, 2);
  assert.equal(collapsed.check?.roll, 90);
  assert.equal(collapsed.check?.lean, -40);
  assert.equal(collapsed.check?.adjusted, 130);
  assert.equal(collapsed.check?.factor, 0.25);
  assert.ok(collapsed.outcome.includes('（性格：冷酷。冷酷让你做「就地以神识探入」时不留情面，只求做完）'));
  assert.ok(collapsed.outcome.includes('（检定：大败。「就地以神识探入」没做成，只剩半截结果）'));
  assert.ok(collapsed.outcome.endsWith('（检定：大败。「就地以神识探入」没做成，只剩半截结果）'));
});

test('选项自带的性格句和检定句盖过默认句', () => {
  const custom = {
    ...event,
    options: [
      {
        ...event.options[0],
        personalityText: { metal: { yang: '守正把玉简一字一字读完' } },
        checkText: { success: '神识一次印全' },
      },
    ],
  };
  const outcome = applyOption(
    { cultivation: 0, rngSeed: 20, personality: persona(15, 0), element: '金' },
    custom,
    0,
  );
  assert.ok(outcome.outcome.includes('（性格：守正。守正把玉简一字一字读完）'));
  assert.ok(outcome.outcome.includes('（检定：大成。神识一次印全）'));
});

test('多人历练只认同境界同阶位，分档仍按原来的性格检定', () => {
  const together = { ...event, together: true as const };
  assert.equal(suitableCompany(together, undefined), false);
  assert.equal(suitableCompany(together, [{ realm: '筑基', stage: '前期' }]), false);
  assert.equal(suitableCompany(together, [{ realm: '炼气', stage: '中期' }]), false);
  assert.equal(suitableCompany(together, [{ realm: '炼气', stage: '前期' }]), true);
  assert.equal(suitableCompany(event, undefined), true);

  const outcome = applyOption(
    { cultivation: 0, rngSeed: 20, personality: persona(0, 0), element: '金' },
    together,
    0,
  );
  assert.equal(outcome.tier, 'success');
  assert.equal(outcome.cultivationGain, 8);
});
