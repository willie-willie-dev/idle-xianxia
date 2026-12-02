import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildBreakthroughParticles,
  buildLianxiParticles,
  buildMeditateParticles,
  buildOutcomeBurst,
  buildRestParticles,
  buildStoryParticles,
  sceneArtUrl,
  stepSceneParticle,
} from '../src/ui/scene-stage.ts';
import { nextSeed, seedToUnit } from '../src/systems/rng.ts';
import { createMemoryApp } from '../src/app.ts';
import { EVENTS } from '../src/data/events.ts';
import { DAILY_EVENTS } from '../src/data/daily-events.ts';
import type { QiKey } from '../src/systems/qi.ts';

test('全部 11 个场景图资源（闭关、打坐、突破、故事线 + 七处灵地）都映射到对应工笔图', () => {
  const keys = ['meditate', 'rest', 'breakthrough', 'story', 'metal', 'wood', 'water', 'fire', 'earth', 'void', 'chaos'] as const;
  for (const key of keys) {
    const url = sceneArtUrl(key);
    assert.ok(url.includes(`scene-${key}.jpg`), `${key} 应指向 scene-${key}.jpg`);
  }
});

test('闭关螺旋粒子按吸收灵气种类生成，并随时间向丹田收敛', () => {
  const lines = [
    { key: 'metal' as QiKey, amount: 12, rate: 0.8, cultivationGain: 9.6, reason: 'technique' as const },
    { key: 'fire' as QiKey, amount: 4, rate: 0.28, cultivationGain: 1.12, reason: 'technique' as const },
  ];
  const particles = buildMeditateParticles(lines, () => 0.5);
  const spirals = particles.filter((p) => p.kind === 'spiral');
  assert.ok(spirals.length >= 20, '应生成足量螺旋粒子');
  assert.ok(spirals.some((p) => p.qiKey === 'metal'));
  assert.ok(spirals.some((p) => p.qiKey === 'fire'));

  const sample = spirals[0];
  const r0 = sample.radius;
  // 跳过延迟并前进半程
  stepSceneParticle(sample, sample.delay + 0.4, 'meditate');
  assert.ok(sample.radius < r0, '螺旋粒子应向丹田中心收敛');
});

test('打坐回气粒子向膝上收敛，体力已满时仍有调息粒子', () => {
  const full = buildRestParticles(40, () => 0.4);
  const spirals = full.filter((p) => p.kind === 'spiral');
  assert.ok(spirals.length >= 30);
  const sample = spirals[0];
  const r0 = sample.radius;
  stepSceneParticle(sample, sample.delay + 0.45, 'rest');
  assert.ok(sample.radius < r0, '回气粒子应旋向膝上');

  const idle = buildRestParticles(0, () => 0.5);
  assert.ok(idle.some((p) => p.kind === 'spiral'), '体力已满也要有调息动画');
});

test('打坐返回的 summary 列出体力、修为、灵气与天时的前后值', async () => {
  const app = createMemoryApp();
  const created = await app.create('云澜');
  created.stamina = 55;
  created.qi = { ...created.qi, wood: 8 };
  const beforeCult = created.cultivation;
  const beforeDay = created.time.day;

  const turn = await app.rest();
  assert.equal(turn.gained, 40);
  assert.equal(turn.summary.staminaBefore, 55);
  assert.equal(turn.summary.staminaAfter, 95);
  assert.equal(turn.summary.staminaRoom, 45);
  assert.equal(turn.summary.restoreCap, 40);
  assert.equal(turn.summary.cultivationBefore, beforeCult);
  assert.equal(turn.summary.cultivationAfter, turn.character.cultivation);
  assert.equal(turn.summary.qiTotalBefore, 8);
  assert.equal(turn.summary.qiTotalAfter, 8);
  assert.equal(turn.summary.dayBefore, beforeDay);
  assert.equal(turn.summary.dayAfter, turn.character.time.day);
  assert.equal(turn.summary.daysElapsed, 1);
  assert.ok(turn.summary.npcDeltas.length > 0);
});

test('突破粒子旋向云台中央，失败时粒子更少', () => {
  const won = buildBreakthroughParticles(true, () => 0.4);
  const lost = buildBreakthroughParticles(false, () => 0.4);
  assert.ok(won.length > lost.length);
  const sample = won[0];
  const r0 = sample.radius;
  stepSceneParticle(sample, sample.delay + 0.4, 'breakthrough');
  assert.ok(sample.radius < r0);
  assert.ok(lost.every((p) => p.qiKey === 'earth' || p.qiKey === 'void'));
});

test('故事线金尘只在宝库里飘，不往中心旋', () => {
  const motes = buildStoryParticles(() => 0.3);
  assert.ok(motes.length > 10);
  assert.ok(motes.every((p) => p.kind === 'ambient' && (p.qiKey === 'metal' || p.qiKey === 'earth')));
  const sample = motes[0];
  const y0 = sample.y;
  stepSceneParticle(sample, 0.4, 'story');
  assert.ok(sample.y < y0);
});

test('持破境丹且修为足门槛时，突破 summary 记下阶位、扣门槛与耗丹', async () => {
  const app = createMemoryApp();
  const created = await app.create('云澜');
  const threshold = created.nextThreshold;
  created.cultivation = threshold;
  created.inventory = [
    {
      uid: 'pill-1',
      kind: 'consumable',
      itemId: 'pojing-dan',
      count: 2,
      fromEventId: 'test',
      obtainedAt: 1,
    },
  ];
  const turn = await app.breakthrough();
  assert.equal(turn.result.success, true);
  assert.equal(turn.summary.success, true);
  assert.equal(turn.summary.cultivationBefore, threshold);
  assert.equal(turn.summary.cultivationAfter, 0);
  assert.notEqual(turn.summary.realmAfter, turn.summary.realmBefore);
  assert.equal(turn.summary.pillBefore, 2);
  assert.equal(turn.summary.pillAfter, 1);
  assert.equal(turn.summary.pillUsed, true);
  assert.equal(turn.summary.successRate, 1);
  assert.equal(turn.summary.daysElapsed, 0);
  assert.equal(turn.summary.lost, 0);
});

test('无破境丹且掷点落在失败区时，突破 summary 记下扣修为且不升阶', async () => {
  let seed = 1;
  while (seedToUnit(nextSeed(seed)) < 0.8) seed += 1;
  const app = createMemoryApp();
  const created = await app.create('云澜');
  created.rngSeed = seed;
  created.cultivation = created.nextThreshold + 9;
  const before = created.cultivation;
  const turn = await app.breakthrough();
  assert.equal(turn.summary.success, false);
  assert.equal(turn.summary.realmAfter, turn.summary.realmBefore);
  assert.ok(turn.summary.lost > 0);
  assert.equal(turn.summary.cultivationAfter, before - turn.summary.lost);
  assert.equal(turn.summary.pillUsed, false);
  assert.equal(turn.summary.successRate, 0.8);
  assert.ok(turn.summary.roll >= 0.8);
});

test('历练天象粒子与结果爆发粒子按灵地和结果档位工作', () => {
  const wood = buildLianxiParticles('wood', () => 0.4);
  assert.ok(wood.length > 20);
  assert.ok(wood.every((p) => p.qiKey === 'wood'));

  const burst = buildOutcomeBurst('wood', 0.5, 0.5, 'huge-success', () => 0.5);
  assert.equal(burst.length, 36);
  const first = burst[0];
  assert.equal(stepSceneParticle(first, 0.1, 'lianxi'), true);
  assert.equal(stepSceneParticle(first, 5, 'lianxi'), false, '超时后爆发粒子自然消散');
});

test('闭关打坐返回的 summary 包含全部前后数值与逐行灵气转化明细', async () => {
  const app = createMemoryApp();
  await app.create('云澜', {
    spiritRoots: { metal: 60, wood: 40, water: 0, fire: 0, earth: 0 },
  });
  const pick = [...EVENTS, ...DAILY_EVENTS].find((item) => item.id === 'world-lianqi-qian-solo-mogen');
  assert.ok(pick);
  const ev = await app.resolveEvent(pick, 0);
  const techItem = ev.granted.find((item) => item.kind === 'technique');
  assert.ok(techItem);
  await app.equipTechnique(0, techItem.uid);

  const cur = app.current();
  assert.ok(cur);
  // 放入金（有灵根）、水（无灵根）、混沌（固率 5%）、空（不化修为）四种灵气
  cur.qi = { metal: 10, wood: 0, water: 6, fire: 0, earth: 0, void: 3, chaos: 4 };
  const beforeCult = cur.cultivation;
  const beforeStam = cur.stamina;
  const beforeDay = cur.time.day;

  const turn = await app.absorb();
  assert.equal(turn.blocked, false);
  assert.ok(turn.summary, '闭关成功应返回 summary 明细');
  const s = turn.summary;
  assert.equal(s.techniqueId, techItem.techniqueId);
  assert.equal(s.cultivationBefore, beforeCult);
  assert.equal(s.cultivationAfter, turn.character.cultivation);
  assert.equal(s.staminaBefore, beforeStam);
  assert.equal(s.staminaAfter, beforeStam - 5);
  assert.equal(s.staminaCost, 5);
  assert.equal(s.dayBefore, beforeDay);
  assert.equal(s.dayAfter, beforeDay + 1);
  assert.equal(s.daysElapsed, 1);
  assert.equal(s.totalQiCleared, 23);
  assert.equal(s.totalQiSpent, 14); // metal 10 + chaos 4

  const byKey = new Map(s.qiLines.map((line) => [line.key, line]));
  assert.equal(byKey.get('metal')?.reason, 'technique');
  assert.equal(byKey.get('water')?.reason, 'no-root');
  assert.equal(byKey.get('water')?.cultivationGain, 0);
  assert.equal(byKey.get('void')?.reason, 'void');
  assert.equal(byKey.get('void')?.cultivationGain, 0);
  assert.equal(byKey.get('chaos')?.reason, 'chaos');
  assert.ok(Math.abs((byKey.get('chaos')?.cultivationGain ?? 0) - 0.2) < 1e-9);
  assert.equal(s.npcDeltas.length, 5);
});
