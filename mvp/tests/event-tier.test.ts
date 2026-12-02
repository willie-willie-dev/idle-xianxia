import assert from 'node:assert/strict';
import { test } from 'node:test';

import { techniquesOfRealm } from '../src/data/balance.ts';
import { eventPool, suitableCompany } from '../src/event/index.ts';
import { personalityPair } from '../src/event/response.ts';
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

const event = eventPool.byId('world-lianqi-qian-solo-mogen');
if (event === null) throw new Error('缺少炼气前期单人奇遇');
const base = event.baseGain ?? 10;

test('炼气前期这条是一次性奇遇，基础灵气按境界阈值', () => {
  assert.equal(event.kind, 'story');
  assert.equal(event.id, 'world-lianqi-qian-solo-mogen');
  assert.equal(base, 10);
});

test('没带性格时仍按选项原文给修为，不分档', () => {
  const outcome = applyOption({ cultivation: 20, rngSeed: 10 }, event, 0);
  assert.equal(outcome.cultivationGain, base);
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
    { seed: 10, tier: 'huge-success', gain: base * 2 },
    { seed: 20, tier: 'success', gain: base },
    { seed: 50, tier: 'failure', gain: base * 0.5 },
    { seed: 90, tier: 'huge-failure', gain: base * 0.25 },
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
  assert.equal(boosted.cultivationGain, base * 2);
  assert.equal(boosted.stance, '守正');
  assert.equal(boosted.check?.element, '金');
  assert.equal(boosted.check?.roll, 20);
  assert.equal(boosted.check?.lean, 15);
  assert.equal(boosted.check?.adjusted, 5);
  assert.equal(boosted.check?.baseGain, base);
  assert.equal(boosted.check?.factor, 2);
  const upright = event.responses?.find((row) => row.element === 'metal' && row.side === 'yang');
  assert.equal(boosted.outcome, upright?.results['huge-success'].text);
  const hotIndex = event.options.findIndex((option) => option.text.includes('热血'));
  const hotPick = applyOption(
    { cultivation: 0, rngSeed: 20, personality: persona(15, 0), element: '金' },
    event,
    hotIndex,
  );
  assert.equal(hotPick.stance, '热血');
  assert.equal(hotPick.check?.element, '火');
  assert.notEqual(hotPick.outcome, boosted.outcome);

  const slipped = applyOption(
    { cultivation: 0, rngSeed: 10, personality: persona(0, 40), element: '金' },
    event,
    0,
  );
  assert.equal(slipped.tier, 'failure');
  assert.equal(slipped.cultivationGain, base * 0.5);

  const collapsed = applyOption(
    { cultivation: 0, rngSeed: 90, personality: persona(0, 40), element: '金' },
    event,
    0,
  );
  assert.equal(collapsed.tier, 'huge-failure');
  assert.equal(collapsed.cultivationGain, base * 0.25);
  assert.equal(collapsed.check?.element, '金');
  assert.equal(collapsed.check?.roll, 90);
  assert.equal(collapsed.check?.lean, -40);
  assert.equal(collapsed.check?.adjusted, 130);
  assert.equal(collapsed.check?.factor, 0.25);
  assert.equal(collapsed.stance, '守正');
  assert.equal(collapsed.outcome, upright?.results['huge-failure'].text);
});

test('选项自带的性格句和检定句盖过默认句', () => {
  const custom = {
    ...event,
    responses: undefined,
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
  assert.equal(outcome.cultivationGain, base);
});

test('界面只留主要性格那一对：差更大的一行，差一样时取更高的一极', () => {
  const responses = event.responses;
  assert.ok(responses);
  assert.deepEqual(
    personalityPair(persona(0, 0), responses)?.map((row) => row.word),
    ['热血', '贪婪'],
  );

  const metalRoot = persona(0, 0);
  metalRoot.metal = { yang: 40, yin: 40 };
  assert.deepEqual(
    personalityPair(metalRoot, responses)?.map((row) => row.word),
    ['守正', '冷酷'],
  );

  const metalGap = persona(0, 0);
  metalGap.fire = { yang: 30, yin: 30 };
  metalGap.metal = { yang: 8, yin: 0 };
  assert.deepEqual(
    personalityPair(metalGap, responses)?.map((row) => row.word),
    ['守正', '冷酷'],
  );
});
