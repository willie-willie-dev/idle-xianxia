import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMemoryApp } from '../src/app.ts';
import { LOCATIONS } from '../src/data/locations.ts';
import { techniqueById } from '../src/data/balance.ts';
import { eventPool } from '../src/event/index.ts';
import {
  convertHeldQi,
  normalizeQi,
} from '../src/systems/qi.ts';
import type { MvpCharacter } from '../src/types.ts';

const EPS = 1e-9;

function close(actual: number, expected: number, label: string): void {
  assert.ok(
    Math.abs(actual - expected) <= EPS,
    `${label}：期望 ${expected}，实际 ${actual}`,
  );
}

function expectAbsorb(character: MvpCharacter, techniqueId: string): number {
  return convertHeldQi(
    normalizeQi(character.qi),
    character.spiritRoots,
    techniqueById(techniqueId),
  ).cultivationGain;
}

function eventById(id: string) {
  const event = eventPool.byId(id);
  assert.ok(event, `事件池里应有 ${id}`);
  return event;
}

test('新角色初始无功法：功法槽为空、背包为空、生效功法为 null', async () => {
  const app = createMemoryApp();
  const character = await app.create('沈青');

  assert.deepEqual(character.techniques, [null]);
  assert.deepEqual(character.inventory, []);
  assert.equal(character.activeSlot, 0);
  assert.deepEqual(app.ownedTechniques(), []);
  assert.deepEqual(app.inventory(), []);
});

test('无功法吸收：gain = 0、blocked = true、不推进时间与种子', async () => {
  const app = createMemoryApp();
  await app.create('沈青');
  const before = app.current();
  assert.ok(before);

  for (let i = 0; i < 3; i += 1) {
    const turn = await app.absorb();
    assert.equal(turn.blocked, true);
    assert.equal(turn.gain, 0);
    assert.equal(turn.absorption, null);
    assert.equal(turn.capped, false);
    assert.equal(turn.character.cultivation, 0);
    assert.equal(turn.character.time.day, before.time.day);
    assert.equal(turn.character.time.tick, before.time.tick);
    assert.equal(turn.character.rngSeed, before.rngSeed);
  }
});

test('历练拿到青木诀 → 进背包；装备前仍无修为，装备后吸收按事件灵地留下的灵气', async () => {
  const app = createMemoryApp();
  await app.create('沈青');

  const source = eventById('world-lianqi-qian-solo-mogen');
  const land = LOCATIONS.find((item) => item.name === source.location);
  assert.ok(land, '这条历练应写着自己的灵地');
  const resolved = await app.resolveEvent(source, 0);
  assert.equal(resolved.granted.length, 1);
  const item = resolved.granted[0];
  assert.equal(techniqueById(item.techniqueId).realm, '炼气');
  // 建号后带性格：选项基础修为 8 会按四档缩放；种子随机，只核对倍数与累加。
  const eventGain = resolved.outcome.cultivationGain;
  assert.ok(
    resolved.outcome.tier !== undefined && resolved.outcome.check !== undefined,
    '历练应带回性格检定',
  );
  close(eventGain, (source.baseGain ?? 10) * resolved.outcome.check.factor, '性格缩放灵气');
  close(resolved.character.cultivation, 0, '事件灵气只入池，不自动转化成修为');
  close(resolved.character.qi[land.dominant], eventGain, `灵气整笔留在${land.name}`);
  for (const key of ['metal', 'wood', 'water', 'fire', 'earth', 'void', 'chaos'] as const) {
    if (key === land.dominant) continue;
    close(resolved.character.qi[key], 0, `${key} 不应因这次历练增加`);
  }

  // 只在背包里，还没装备 → 吸收仍然被门禁挡住
  const stillBlocked = await app.absorb();
  assert.equal(stillBlocked.blocked, true);
  assert.equal(stillBlocked.gain, 0);
  close(stillBlocked.character.cultivation, 0, '没装备时修为仍是 0');

  const equipped = await app.equipTechnique(0, item.uid);
  assert.equal(equipped.techniques[0], item.techniqueId);
  assert.equal(equipped.activeSlot, 0);

  equipped.qi = { ...equipped.qi, wood: equipped.qi.wood + 10 };
  const dayBefore = equipped.time.day;
  const turn = await app.absorb();
  assert.equal(turn.blocked, false);
  close(turn.gain, expectAbsorb(equipped, item.techniqueId), '按装备的本境功法化修');
  close(turn.character.cultivation, Math.max(0, turn.gain), '修为累加');
  assert.equal(turn.character.time.day, dayBefore + 1);
  assert.notEqual(turn.absorption, null);
});

test('换上另一本功法会替换唯一槽，吸收立刻按新功法计算', async () => {
  const app = createMemoryApp();
  await app.create('沈青');

  const qingmu = await app.resolveEvent(eventById('world-lianqi-qian-solo-mogen'), 0);
  const liehuo = await app.resolveEvent(eventById('world-zhuji-qian-solo-molin'), 0);
  const firstId = qingmu.granted[0].techniqueId;
  const secondId = liehuo.granted[0].techniqueId;
  assert.equal(techniqueById(firstId).realm, '炼气');
  assert.equal(techniqueById(secondId).realm, '筑基');

  const firstEquipped = await app.equipTechnique(0, qingmu.granted[0].uid);
  assert.deepEqual(firstEquipped.techniques, [firstId]);
  firstEquipped.qi = { ...firstEquipped.qi, wood: firstEquipped.qi.wood + 10 };
  const slot0 = await app.absorb();
  close(slot0.gain, expectAbsorb(firstEquipped, firstId), '第一本连同库存灵气');

  const replaced = await app.equipTechnique(0, liehuo.granted[0].uid);
  assert.deepEqual(replaced.techniques, [secondId]);
  replaced.qi = { ...replaced.qi, wood: replaced.qi.wood + 10 };
  const slot1 = await app.absorb();
  close(slot1.gain, expectAbsorb(replaced, secondId), '换成筑基功法');
  assert.notEqual(slot0.gain, slot1.gain);
});

test('装备到唯一槽后吸收立刻生效', async () => {
  const app = createMemoryApp();
  await app.create('沈青');

  const resolved = await app.resolveEvent(eventById('world-lianqi-qian-solo-mogen'), 0);
  const equipped = await app.equipTechnique(0, resolved.granted[0].uid);
  assert.deepEqual(equipped.techniques, [resolved.granted[0].techniqueId]);
  assert.equal(equipped.activeSlot, 0);
  equipped.qi = { ...equipped.qi, wood: equipped.qi.wood + 10 };

  const active = await app.absorb();
  assert.equal(active.blocked, false);
  close(active.gain, expectAbsorb(equipped, resolved.granted[0].techniqueId), '唯一槽的本境功法化修');
});
