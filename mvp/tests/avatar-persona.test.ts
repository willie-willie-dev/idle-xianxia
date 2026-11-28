import assert from 'node:assert/strict';
import { test } from 'node:test';

import { avatarPersona } from '../src/avatar/persona.ts';

test('头像气质带上性别和年龄', () => {
  assert.equal(
    avatarPersona('鹅蛋脸，浅紫道袍', 'female', 24),
    '性别：女性。成年女子，女相，不要胡须，不要男性身体。鹅蛋脸，浅紫道袍。年龄：24岁。',
  );
  assert.equal(
    avatarPersona('  方脸，玄色交领  ', 'male', 18),
    '性别：男性。成年男子，男相，眉骨清楚，下颌有棱角，不要女相，不要女性身体。方脸，玄色交领。年龄：18岁。',
  );
});

test('头像气质拒绝非法性别和年龄', () => {
  assert.throws(() => avatarPersona('脸', 'male', 15), /年龄必须是16到80的整数/);
  assert.throws(() => avatarPersona('脸', 'other' as 'male', 18), /性别无效/);
});
