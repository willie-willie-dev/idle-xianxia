import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { LOCATIONS } from '../src/data/locations.ts';

interface LandRow {
  id: string;
  name: string;
  dominant: string;
}

interface BeingRow {
  key: string;
  kind: string;
  name: string;
  landId: string;
  landName: string;
  color: string;
  form: string;
  nature: string;
}

interface WorldFile {
  seed: number;
  lands: LandRow[];
  plants: BeingRow[];
  beasts: BeingRow[];
  artifacts: BeingRow[];
}

const world = JSON.parse(
  readFileSync(new URL('../../tools/world-gen/out/world-seed-1.json', import.meta.url), 'utf8'),
) as WorldFile;

test('定下的那一套挂在现有七块灵地上', () => {
  const lands = new Map(LOCATIONS.map((land) => [land.id, land]));
  assert.equal(world.seed, 1);
  assert.equal(world.lands.length, LOCATIONS.length);
  for (const land of world.lands) {
    const known = lands.get(land.id);
    assert.ok(known, land.id);
    assert.equal(known.name, land.name);
    assert.equal(known.dominant, land.dominant);
  }
  assert.equal(world.plants.length, 3);
  assert.equal(world.beasts.length, 3);
  assert.equal(world.artifacts.length, 3);
  for (const being of [...world.plants, ...world.beasts, ...world.artifacts]) {
    const land = lands.get(being.landId);
    assert.ok(land, being.name);
    assert.equal(land.name, being.landName);
    assert.ok(being.color.length > 0);
    assert.ok(being.form.length > 0);
    assert.ok(being.nature.length > 0);
  }
});
