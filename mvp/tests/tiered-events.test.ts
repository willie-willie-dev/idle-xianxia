import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createMemoryApp } from '../src/app.ts';
import { DAILY_COOLDOWN_DAYS, REALMS, REALM_STAGES } from '../src/data/balance.ts';
import { createEventPool, createEventSystem } from '../src/event/index.ts';
import type { GameEvent } from '../src/event/types.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(root, 'tools/event-gen/gen-tiered.py');
const outFile = path.join(root, 'tools/event-gen/out/tiered-99.json');

/** 离开本阶所需修为。成功基数 = round(阈值 / 10)。 */
const THRESHOLDS: Record<string, number> = {
  '炼气|前期': 100,
  '炼气|中期': 240,
  '炼气|后期': 430,
  '筑基|前期': 700,
  '筑基|中期': 1080,
  '筑基|后期': 1600,
  '金丹|前期': 2300,
  '金丹|中期': 3200,
  '金丹|后期': 3200,
};

function loadEvents(): GameEvent[] {
  const parsed: unknown = JSON.parse(readFileSync(outFile, 'utf8'));
  assert.ok(Array.isArray(parsed), '产出应是数组');
  return parsed as GameEvent[];
}

function assertEventShape(event: GameEvent): void {
  assert.equal(typeof event.id, 'string');
  assert.ok(event.id.length > 0);
  assert.equal(event.kind, 'daily');
  assert.ok(REALMS.includes(event.realm), event.id);
  assert.ok(REALM_STAGES.includes(event.stage), event.id);
  assert.equal(typeof event.title, 'string');
  assert.ok(event.title.length > 0);
  assert.equal(typeof event.text, 'string');
  assert.ok(event.text.length > 0);
  assert.ok(event.options.length === 2 || event.options.length === 3, event.id);
  for (const option of event.options) {
    assert.equal(typeof option.text, 'string');
    assert.ok(option.text.length > 0, event.id);
    assert.equal(typeof option.outcome, 'string');
    assert.ok(option.outcome.length >= 20, `${event.id} 的结果交代太短`);
    assert.equal(typeof option.cultivationGain, 'number');
    assert.ok(option.cultivationGain !== undefined && option.cultivationGain > 0, event.id);
  }
}

test('分层日常生成器', async (t) => {
  await t.test('gen-tiered.py 能跑通，产出符合事件结构', () => {
    const run = spawnSync('python3', [script], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.match(run.stdout, /count 99/);

    const events = loadEvents();
    assert.equal(events.length, 99);
    const ids = events.map((event) => event.id);
    assert.equal(new Set(ids).size, 99);
    for (const event of events) assertEventShape(event);
    createEventPool(events);
  });

  await t.test('99 条的数量、阶位分布和修为符合分层', () => {
    const events = loadEvents();
    assert.equal(events.length, 99);

    for (const realm of REALMS) {
      assert.equal(events.filter((event) => event.realm === realm).length, 33, realm);
      for (const stage of REALM_STAGES) {
        const bucket = events.filter((event) => event.realm === realm && event.stage === stage);
        const base = Math.round(THRESHOLDS[`${realm}|${stage}`] / 10);
        const light = Math.max(1, Math.round(base * 0.7));
        assert.equal(bucket.length, 11, `${realm}·${stage}`);
        for (const event of bucket) {
          assert.equal(event.options[0]?.cultivationGain, base, event.id);
          assert.equal(event.options[1]?.cultivationGain, light, event.id);
        }
      }
    }
  });

  await t.test('接入循环后日常可重复，冷却结束不会永久用尽', async () => {
    const events = loadEvents();
    const pool = createEventPool(events);
    const app = createMemoryApp(createEventSystem({ pool }));
    const created = await app.create('青禾');
    assert.equal(created.realm, '炼气');
    assert.equal(created.stage, '前期');

    const stageEvents = events.filter((event) => event.realm === '炼气' && event.stage === '前期');
    const drawn = await app.drawEvent();
    assert.ok(drawn.event);
    assert.equal(drawn.event.kind, 'daily');
    assert.equal(drawn.event.realm, '炼气');
    assert.equal(drawn.event.stage, '前期');
    assert.ok(stageEvents.some((event) => event.id === drawn.event?.id));
    await app.resolveEvent(drawn.event, 0);
    assert.deepEqual(app.current()?.eventState.doneIds, []);

    for (let i = 0; i < DAILY_COOLDOWN_DAYS; i += 1) {
      await app.rest();
    }
    const again = await app.drawEvent();
    assert.ok(again.event, '冷却结束后应能再抽到');
    assert.equal(again.event.kind, 'daily');
    assert.ok(stageEvents.some((event) => event.id === again.event?.id));
    assert.equal(app.current()?.eventState.doneIds.includes(again.event.id), false);
  });
});
