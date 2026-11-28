import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMemoryApp } from '../../src/app.ts';
import type { GameApp } from '../../src/app.ts';
import { DAILY_EVENTS } from '../../src/data/daily-events.ts';
import { EVENTS } from '../../src/data/events.ts';

const base = process.env.SMOKE_BASE ?? 'http://127.0.0.1:3210';
const daoName = '青禾';

function pillCount(app: GameApp): number {
  return app.inventory().reduce((sum, item) => {
    if (item.kind === 'consumable' && item.itemId === 'pojing-dan') return sum + item.count;
    return sum;
  }, 0);
}

async function playEvent(app: GameApp, title: string, optionIndex: number): Promise<void> {
  const event = [...EVENTS, ...DAILY_EVENTS].find((item) => item.title === title);
  assert.ok(event, `事件池里没有「${title}」`);
  await app.resolveEvent(event, optionIndex);
}

test('登仙核心循环', async (t) => {
  const app = createMemoryApp();

  await t.test('3210 上的游戏页可打开', async () => {
    const game = await fetch(`${base}/`);
    assert.equal(game.status, 200);
    const html = await game.text();
    assert.match(html, /<title>登仙 · MVP<\/title>/);
    const src = html.match(/src="([^"]+\.js)"/);
    assert.ok(src, '游戏页没有脚本');
    const bundle = await fetch(new URL(src[1], base));
    assert.equal(bundle.status, 200);
    const source = await bundle.text();
    assert.match(source, /山道拾遗/);
    assert.match(source, /青岚引息/);
  });

  await t.test('用道号创建角色', async () => {
    const created = await app.create(daoName);
    assert.equal(created.name, daoName);
    assert.equal(created.realm, '炼气');
    assert.equal(created.stage, '前期');
    assert.equal(created.cultivation, 0);
    assert.equal(created.nextThreshold, 100);
    assert.deepEqual(created.techniques, [null]);
    assert.equal(created.inventory.length, 0);
    const listed = await app.list();
    assert.ok(listed.some((item) => item.name === daoName));
  });

  await t.test('没有功法时吸收不加修为', async () => {
    const before = app.current();
    assert.ok(before);
    const turn = await app.absorb('volcano');
    assert.equal(turn.blocked, true);
    assert.equal(turn.blockedReason, 'technique');
    assert.equal(turn.gain, 0);
    assert.equal(turn.character.cultivation, before.cultivation);
    assert.equal(turn.character.time.day, before.time.day);
  });

  await t.test('打坐推进一天', async () => {
    const before = app.current();
    assert.ok(before);
    const turn = await app.rest();
    assert.equal(turn.character.time.day, before.time.day + 1);
    assert.equal(turn.character.stamina, before.staminaMax);
    assert.equal(turn.character.cultivation, before.cultivation);
  });

  await t.test('修为不足时突破失败且不扣修为', async () => {
    const before = app.current();
    assert.ok(before);
    assert.ok(before.cultivation < before.nextThreshold);
    const turn = await app.breakthrough();
    assert.equal(turn.result.success, false);
    assert.equal(turn.result.lost, 0);
    assert.equal(turn.character.stage, '前期');
    assert.equal(turn.character.cultivation, before.cultivation);
    assert.equal(pillCount(app), 0);
  });

  await t.test('历练山道拾遗获得一本炼气功法', async () => {
    await playEvent(app, '山道拾遗', 0);
    const item = app.inventory().find((entry) => entry.kind === 'technique');
    assert.ok(item, '背包里没有功法');
    assert.equal(item.fromEventId, 'lianqi-01');
    const equipped = await app.equipTechnique(0, item.uid);
    assert.equal(equipped.techniques[0], item.techniqueId);
    assert.equal(equipped.activeSlot, 0);
  });

  await t.test('装备后吸收化掉已有灵气并消耗体力', async () => {
    const before = app.current();
    assert.ok(before);
    before.qi = { ...before.qi, wood: before.qi.wood + 10 };
    const turn = await app.absorb('spirit-spring');
    assert.equal(turn.blocked, false);
    assert.notEqual(turn.gain, 0);
    assert.equal(turn.character.time.day, before.time.day + 1);
    assert.equal(turn.character.stamina, before.stamina - 5);
  });

  await t.test('历练溪畔灵鲤获得破境丹，且不能直接服用', async () => {
    await playEvent(app, '溪畔灵鲤', 0);
    assert.equal(pillCount(app), 2);
    const pill = app.inventory().find((entry) => entry.kind === 'consumable' && entry.itemId === 'pojing-dan');
    assert.ok(pill);
    await assert.rejects(() => app.useItem(pill.uid), /不能直接使用/);
    assert.equal(pillCount(app), 2);
  });

  await t.test('持有破境丹且修为足够时突破成功并消耗一枚', async () => {
    const ready = app.current();
    assert.ok(ready);
    ready.cultivation = ready.nextThreshold;
    assert.ok(ready.cultivation >= ready.nextThreshold);
    const beforePills = pillCount(app);
    assert.equal(beforePills, 2);
    const turn = await app.breakthrough();
    assert.equal(turn.result.success, true);
    assert.equal(turn.character.realm, '炼气');
    assert.equal(turn.character.stage, '中期');
    assert.equal(pillCount(app), beforePills - 1);
    assert.ok(app.inventory().some((entry) => entry.kind === 'technique' && entry.fromEventId === 'lianqi-01'));
  });
});
