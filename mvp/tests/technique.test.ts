import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createApp } from '../src/app.ts';
import type { GameApp } from '../src/app.ts';
import {
  DEFAULT_ROOTS,
  START_INVENTORY,
  START_SLOTS,
  TECHNIQUE_LIBRARY,
  TECHNIQUE_SLOT_COUNT,
  nextThresholdOf,
  techniqueById,
} from '../src/data/balance.ts';
import { VOLCANO } from '../src/data/locations.ts';
import {
  convertHeldQi,
  normalizeQi,
} from '../src/systems/qi.ts';
import { MemoryCharacterRepository, withDefaults } from '../src/storage/repository.ts';
import { absorb } from '../src/systems/absorb.ts';
import type {
  InventoryItem,
  MvpCharacter,
  TechniqueSlot,
} from '../src/types.ts';

const EPS = 1e-9;

function close(actual: number, expected: number, label: string): void {
  assert.ok(
    Math.abs(actual - expected) <= EPS,
    `${label}：期望 ${expected}，实际 ${actual}`,
  );
}

/** 某功法在「火山 + 默认灵根」下的单次修为产出。 */
function expectClosed(character: MvpCharacter, techniqueId: string): number {
  return convertHeldQi(
    normalizeQi(character.qi),
    character.spiritRoots,
    techniqueById(techniqueId),
  ).cultivationGain;
}

function gainOf(id: string): number {
  const def = techniqueById(id);
  return absorb(VOLCANO, DEFAULT_ROOTS, def).cultivationGain;
}

/** 造一条测试用背包物品。 */
function makeItem(techniqueId: string): InventoryItem {
  return {
    uid: crypto.randomUUID(),
    kind: 'technique',
    techniqueId,
    fromEventId: 'test',
    obtainedAt: 1,
  };
}

/** 先建号、再往背包里塞功法，最后交给 app（生产路径不提供凭空发功法）。 */
async function seededApp(ids: readonly string[]): Promise<{
  app: GameApp;
  repo: MemoryCharacterRepository;
  id: string;
}> {
  const repo = new MemoryCharacterRepository();
  const created = await repo.create({ name: '沈青' });
  await repo.update(created.id, { inventory: ids.map(makeItem) });
  const app = createApp(repo);
  await app.enter(created.id);
  return { app, repo, id: created.id };
}

/** 从背包按功法 id 找 uid，装备到指定槽。 */
async function equipOwned(
  app: GameApp,
  slot: TechniqueSlot,
  techniqueId: string,
): Promise<MvpCharacter> {
  const item = app.inventory().find((entry) => entry.techniqueId === techniqueId);
  assert.ok(item !== undefined, `背包里应有 ${techniqueId}`);
  return app.equipTechnique(slot, item.uid);
}

test('初始功法槽为空：techniques = [null]，activeSlot = 0，背包为空', async () => {
  const repo = new MemoryCharacterRepository();
  const character = await repo.create({ name: '沈青' });

  assert.equal(TECHNIQUE_SLOT_COUNT, 1);
  assert.equal(character.techniques.length, 1);
  assert.deepEqual(character.techniques, [...START_SLOTS]);
  assert.deepEqual(character.inventory, [...START_INVENTORY]);
  assert.equal(character.activeSlot, 0);

  assert.equal(TECHNIQUE_LIBRARY.length, 15);
  for (const realm of ['炼气', '筑基', '金丹'] as const) {
    const books = TECHNIQUE_LIBRARY.filter((def) => def.realm === realm);
    assert.equal(books.length, 5, realm);
    assert.deepEqual(
      [...books.map((def) => def.element)].sort(),
      ['earth', 'fire', 'metal', 'water', 'wood'],
      realm,
    );
  }
  for (const def of TECHNIQUE_LIBRARY) {
    const values = [def.ratios.metal, def.ratios.wood, def.ratios.water, def.ratios.fire, def.ratios.earth];
    assert.equal(new Set(values).size, 5, `${def.name} 五种比例应各不相同`);
  }
  assert.deepEqual(
    TECHNIQUE_LIBRARY.slice(0, 5).map((def) => def.element),
    ['wood', 'fire', 'earth', 'metal', 'water'],
  );
  assert.deepEqual(techniqueById('qingmu').ratios, {
    metal: 0.05,
    wood: 1,
    water: 0.4,
    fire: 0.25,
    earth: 0.1,
  });
});

test('吸收产出只乘功法的五种比例：火山 + 默认灵根', () => {
  // 火 200、土 30，灵根各 20%。修为 = 灵气 × 灵根比例 × 该行比例。
  const expectVolcano = (id: string): number => {
    const ratios = techniqueById(id).ratios;
    return 200 * 0.2 * ratios.fire + 30 * 0.2 * ratios.earth;
  };
  close(gainOf('qingmu'), expectVolcano('qingmu'), '青木诀');
  close(gainOf('liehuo'), expectVolcano('liehuo'), '烈火诀');
  assert.notEqual(gainOf('qingmu'), gainOf('liehuo'));
  close(gainOf('qingmu'), 10.6, '青木诀 火 0.25、土 0.1');
});

test('app：替换唯一槽后，单次吸收立即按新功法计算', async () => {
  const { app, repo, id } = await seededApp(['qingmu', 'liehuo', 'houtu', 'gengjin', 'xuanshui']);
  const stock = { metal: 0, wood: 0, water: 0, fire: 10, earth: 0, void: 0, chaos: 0 };
  async function withFire(): Promise<MvpCharacter> {
    await repo.update(id, { qi: { ...stock } });
    return app.enter(id);
  }

  await equipOwned(app, 0, 'qingmu');
  const dry = await app.absorb();
  assert.equal(dry.blocked, true);
  assert.equal(dry.blockedReason, 'qi');
  assert.equal(dry.gain, 0);
  assert.equal(dry.character.time.day, 1);

  const firstHeld = await withFire();
  const first = await app.absorb();
  close(first.gain, expectClosed(firstHeld, 'qingmu'), '青木诀');

  const secondEquipped = await equipOwned(app, 0, 'liehuo');
  assert.deepEqual(secondEquipped.techniques, ['liehuo']);
  const secondHeld = await withFire();
  const second = await app.absorb();
  close(second.gain, expectClosed(secondHeld, 'liehuo'), '烈火诀');

  const thirdEquipped = await equipOwned(app, 0, 'gengjin');
  assert.deepEqual(thirdEquipped.techniques, ['gengjin']);
  assert.equal(thirdEquipped.activeSlot, 0);
  const thirdHeld = await withFire();
  const third = await app.absorb();
  close(third.gain, expectClosed(thirdHeld, 'gengjin'), '庚金诀');

  await equipOwned(app, 0, 'xuanshui');
  const fourthHeld = await withFire();
  const fourth = await app.absorb();
  close(fourth.gain, expectClosed(fourthHeld, 'xuanshui'), '玄水诀');
  assert.notEqual(first.gain, second.gain);
});

test('同一功法只能占唯一槽：再装备另一本会替换，不会留下两槽', async () => {
  const { app } = await seededApp(['qingmu', 'liehuo']);
  await equipOwned(app, 0, 'qingmu');
  const replaced = await equipOwned(app, 0, 'liehuo');
  assert.deepEqual(replaced.techniques, ['liehuo']);
  assert.equal(replaced.techniques.length, 1);

  const again = await app.setSlotTechnique(0, 'qingmu');
  assert.deepEqual(again.techniques, ['qingmu']);
});

test('setSlotTechnique / equipTechnique / setActiveSlot：未知 id、未拥有、越界都抛错', async () => {
  const { app } = await seededApp(['qingmu']);

  await assert.rejects(() => app.setSlotTechnique(0, 'bogus'), /未知功法/);
  await assert.rejects(() => app.setSlotTechnique(0, 'liehuo'), /不在背包/);
  await assert.rejects(() => app.setSlotTechnique(3, 'qingmu'), /功法槽位/);
  await assert.rejects(() => app.setSlotTechnique(-1, 'qingmu'), /功法槽位/);
  await assert.rejects(() => app.equipTechnique(0, 'no-such-uid'), /没有这件物品/);
  await assert.rejects(
    () => app.equipTechnique(3, app.inventory()[0].uid),
    /功法槽位/,
  );
  await assert.rejects(() => app.setActiveSlot(3), /功法槽位/);
  await assert.rejects(() => app.setActiveSlot(1.5), /功法槽位/);

  // 抛错不影响存档
  const character = app.current();
  assert.notEqual(character, null);
  assert.equal(character?.techniques[0], null);
  assert.equal(character?.activeSlot, 0);
});

test('迁移：旧单 technique（库外）丢弃为 null，不污染背包；库内则进槽并进背包', async () => {
  const repo = new MemoryCharacterRepository();
  const created = await repo.create({ name: '旧档' });

  const unknown = { ...created } as unknown as Record<string, unknown>;
  delete unknown.techniques;
  delete unknown.activeSlot;
  delete unknown.stage;
  unknown.technique = { name: '玄天诀', absorbRate: 0.33, convertRate: 0.44 };
  const migrated = withDefaults(unknown as unknown as MvpCharacter);

  assert.equal('technique' in migrated, false);
  assert.deepEqual(migrated.techniques, [null]);
  assert.deepEqual(migrated.inventory, []);
  assert.equal(migrated.activeSlot, 0);
  assert.equal(migrated.stage, '前期');

  // 库内功法：按名字匹配到 id，同时补进背包
  const known = { ...created } as unknown as Record<string, unknown>;
  delete known.techniques;
  known.technique = { name: '青岚引息', absorbRate: 0.4, convertRate: 0.3 };
  const matched = withDefaults(known as unknown as MvpCharacter);
  assert.deepEqual(matched.techniques, ['qingmu']);
  assert.equal(matched.inventory.length, 1);
  assert.equal(matched.inventory[0].techniqueId, 'qingmu');
  assert.equal(matched.inventory[0].fromEventId, 'migrated');

  const legacy = { ...created } as unknown as Record<string, unknown>;
  delete legacy.techniques;
  legacy.technique = { name: '青木诀', absorbRate: 0.4, convertRate: 0.3 };
  const fromOldName = withDefaults(legacy as unknown as MvpCharacter);
  assert.deepEqual(fromOldName.techniques, ['qingmu']);
});

test('迁移：既无 technique 也无 techniques → 空槽；缺 stage / activeSlot 也能补', async () => {
  const repo = new MemoryCharacterRepository();
  const created = await repo.create({ name: '史前档' });
  const legacy = { ...created } as unknown as Record<string, unknown>;
  delete legacy.techniques;
  delete legacy.activeSlot;
  delete legacy.stage;
  delete legacy.technique;

  const migrated = withDefaults(legacy as unknown as MvpCharacter);

  assert.deepEqual(migrated.techniques, [null]);
  assert.deepEqual(migrated.inventory, []);
  assert.equal(migrated.activeSlot, 0);
  assert.equal(migrated.stage, '前期');
  assert.equal(migrated.nextThreshold, nextThresholdOf('炼气', '前期'));

  // 老存档境界已有、阶位缺失：按新阶位表重算阈值与上限
  const oldRealm = { ...created, realm: '筑基', cultivation: 900 } as unknown as Record<
    string,
    unknown
  >;
  delete oldRealm.stage;
  oldRealm.cultivationMax = 2000; // 旧三阶数值
  oldRealm.nextThreshold = 500;
  const rebuilt = withDefaults(oldRealm as unknown as MvpCharacter);
  assert.equal(rebuilt.stage, '前期');
  assert.equal(rebuilt.nextThreshold, 700);
  assert.equal(rebuilt.cultivationMax, 2800);
  assert.deepEqual(rebuilt.techniques, [null]);
  assert.deepEqual(rebuilt.inventory, []);
});
