import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_ROOTS,
  PERSONALITY_WORDS,
  personalityFromRoots,
} from '../src/data/balance.ts';
import { MemoryCharacterRepository, withDefaults } from '../src/storage/repository.ts';
import { shiftPersonality } from '../src/systems/personality.ts';
import type { MvpCharacter, Personality } from '../src/types.ts';

test('建号：性格阴阳都抄五行灵根，词表与 01-02 一致', async () => {
  const repo = new MemoryCharacterRepository();
  const character = await repo.create({ name: '沈青' });

  assert.deepEqual(character.personality, personalityFromRoots(DEFAULT_ROOTS));
  assert.equal(character.personality.fire.yang, 20);
  assert.equal(character.personality.fire.yin, 20);
  assert.equal(character.personality.metal.yang, 20);
  assert.equal(character.personality.metal.yin, 20);
  assert.deepEqual(PERSONALITY_WORDS.fire, { yang: '热血', yin: '贪婪' });
  assert.deepEqual(PERSONALITY_WORDS.water, { yang: '包容', yin: '沉溺' });
  assert.deepEqual(PERSONALITY_WORDS.wood, { yang: '传承', yin: '侵夺' });
  assert.deepEqual(PERSONALITY_WORDS.metal, { yang: '守正', yin: '冷酷' });
  assert.deepEqual(PERSONALITY_WORDS.earth, { yang: '厚德', yin: '吝啬' });
});

test('建号：显式性格原样保留，阴面不被清掉；负数拒绝且不落库', async () => {
  const repo = new MemoryCharacterRepository();
  const given: Personality = {
    fire: { yang: 3, yin: 8 },
    water: { yang: 0, yin: 1 },
    wood: { yang: 2, yin: 2 },
    metal: { yang: 9, yin: 0 },
    earth: { yang: 1, yin: 4 },
  };

  const character = await repo.create({ name: '沈青', personality: given });
  assert.deepEqual(character.personality, given);
  assert.equal((await repo.list()).length, 1);

  await assert.rejects(
    () =>
      repo.create({
        name: '破性格',
        personality: { ...given, metal: { yang: -1, yin: 0 } },
      }),
    /非负/,
  );
  assert.equal((await repo.list()).length, 1);
});

test('老存档缺性格：按灵根补初貌，已有合法性格不动', async () => {
  const repo = new MemoryCharacterRepository();
  const created = await repo.create({ name: '沈青' });
  const legacy = { ...created } as MvpCharacter;
  delete (legacy as { personality?: Personality }).personality;

  const filled = withDefaults(legacy);
  assert.deepEqual(filled.personality, personalityFromRoots(created.spiritRoots));
  assert.equal(created.personality.fire.yang, 20);

  const custom: Personality = {
    fire: { yang: 1, yin: 2 },
    water: { yang: 0, yin: 0 },
    wood: { yang: 4, yin: 0 },
    metal: { yang: 0, yin: 7 },
    earth: { yang: 3, yin: 3 },
  };
  const kept = withDefaults({ ...created, personality: custom });
  assert.deepEqual(kept.personality, custom);
});

test('偏移：只改被点的一面，下限为 0，不封顶', () => {
  const start = personalityFromRoots(DEFAULT_ROOTS);
  const up = shiftPersonality(start, 'fire', 'yin', 1);
  assert.equal(up.fire.yin, 21);
  assert.equal(up.fire.yang, start.fire.yang);
  assert.equal(start.fire.yin, 20);

  const floored = shiftPersonality(up, 'fire', 'yin', -5);
  assert.equal(floored.fire.yin, 16);
  assert.equal(floored.fire.yang, 20);

  const high = shiftPersonality(start, 'metal', 'yang', 40);
  assert.equal(high.metal.yang, 60);
  assert.equal(high.metal.yin, 20);
});
